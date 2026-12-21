using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using OrderManagement.Infrastructure.Data;

try
{
    var rootCertificate = Required("PGSSLROOTCERT");

    if (!File.Exists(rootCertificate))
    {
        throw new InvalidOperationException(
            "The RDS CA certificate file is missing.");
    }

    var connection = new NpgsqlConnectionStringBuilder
    {
        Host = Required("PGHOST"),
        Port = 5432,
        Database = Required("PGDATABASE"),
        Username = Required("PGUSER"),
        Password = Required("PGPASSWORD"),
        SslMode = SslMode.VerifyFull,
        GssEncryptionMode = GssEncryptionMode.Disable,
        RootCertificate = rootCertificate,
        Timeout = 30,
        CommandTimeout = 300,
        IncludeErrorDetail = false
    };

    var operation = Environment.GetEnvironmentVariable("DB_SETUP_OPERATION") ?? "migrate";
    if (operation == "initialize-inventory")
    {
        await InventoryDatabaseBootstrap.InitializeAsync(connection,
            Required("PGAPPUSER"), Required("PGAPPPASSWORD"));
        return 0;
    }

    if (operation is "check-inventory-assignment" or "assign-inventory-reservation")
    {
        if (!int.TryParse(Required("OPERATOR_ORDER_ID"), out var orderId) || orderId <= 0)
        {
            throw new InvalidOperationException("OPERATOR_ORDER_ID must be a positive integer.");
        }

        var ordersSettings = new NpgsqlConnectionStringBuilder(connection.ConnectionString)
        {
            Database = "ordermanagement"
        };

        await using var orders = new NpgsqlConnection(ordersSettings.ConnectionString);
        await orders.OpenAsync();

        await using var lookup = new NpgsqlCommand("""
            SELECT o."InventorySubmissionId"
            FROM public."Orders" AS o
            JOIN public."OrderSubmissions" AS s
                ON s."Id" = o."InventorySubmissionId"
            WHERE o."Id" = @order_id AND s."State" = 'Completed'
            """, orders);
        lookup.Parameters.AddWithValue("order_id", orderId);

        if (await lookup.ExecuteScalarAsync() is not Guid reservationId)
        {
            Console.Error.WriteLine($"Order {orderId} has no completed Inventory submission.");
            return 1;
        }

        var inventorySettings = new NpgsqlConnectionStringBuilder(connection.ConnectionString)
        {
            Database = "inventory"
        };

        await using var inventory = new NpgsqlConnection(inventorySettings.ConnectionString);
        await inventory.OpenAsync();

        await using var reservationLookup = new NpgsqlCommand("""
            SELECT status
            FROM public.inventory_reservation
            WHERE reservation_id = @reservation_id
            """, inventory);
        reservationLookup.Parameters.AddWithValue("reservation_id", reservationId);

        if (await reservationLookup.ExecuteScalarAsync() is not string status
            || status != "RESERVED")
        {
            Console.Error.WriteLine($"Order {orderId} has no active Inventory reservation.");
            return 1;
        }

        if (operation == "assign-inventory-reservation")
        {
            var operatorSubject = Required("OPERATOR_SUBJECT").Trim();
            await using var transaction = await inventory.BeginTransactionAsync();

            await using var assign = new NpgsqlCommand("""
                INSERT INTO public.operator_reservation_access
                    (operator_subject, order_id, reservation_id)
                SELECT @operator_subject, @order_id, reservation_id
                FROM public.inventory_reservation
                WHERE reservation_id = @reservation_id AND status = 'RESERVED'
                ON CONFLICT (operator_subject, order_id) DO NOTHING
                """, inventory, transaction);
            assign.Parameters.AddWithValue("operator_subject", operatorSubject);
            assign.Parameters.AddWithValue("order_id", orderId);
            assign.Parameters.AddWithValue("reservation_id", reservationId);
            await assign.ExecuteNonQueryAsync();

            await using var verifyAssignment = new NpgsqlCommand("""
                SELECT reservation_id
                FROM public.operator_reservation_access
                WHERE operator_subject = @operator_subject AND order_id = @order_id
                """, inventory, transaction);
            verifyAssignment.Parameters.AddWithValue("operator_subject", operatorSubject);
            verifyAssignment.Parameters.AddWithValue("order_id", orderId);

            if (await verifyAssignment.ExecuteScalarAsync() is not Guid assignedId
                || assignedId != reservationId)
            {
                Console.Error.WriteLine($"Could not verify the operator assignment for order {orderId}.");
                return 1;
            }

            await transaction.CommitAsync();
            Console.WriteLine($"Verified operator assignment for order {orderId}.");
        }

        Console.WriteLine($"Verified order {orderId}: Inventory reservation {reservationId} is RESERVED.");
        return 0;
    }

    var options = new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseNpgsql(connection.ConnectionString)
        .Options;

    await using var database = new ApplicationDbContext(options);

    if (operation == "grant-admin")
    {
        await GrantAdminAsync(database);
        return 0;
    }
    if (operation != "migrate")
        throw new InvalidOperationException("Unknown database setup operation.");

    Console.WriteLine("Checking pending database migrations.");

    var pending = (
        await database.Database.GetPendingMigrationsAsync()
    ).ToArray();

    Console.WriteLine($"Pending migrations: {pending.Length}");

    await database.Database.MigrateAsync();

    Console.WriteLine("Database migrations completed successfully.");

    await ConfigureApplicationLoginAsync(connection);

    Console.WriteLine("Application login configured.");

    return 0;
}
catch (Exception exception)
{
    Console.Error.WriteLine(
        $"Database setup failed ({exception.GetType().Name}).");

    if (exception is PostgresException postgres)
    {
        Console.Error.WriteLine(
            $"PostgreSQL SQLSTATE: {postgres.SqlState}");
    }

    return 1;
}

static string Required(string name)
{
    var value = Environment.GetEnvironmentVariable(name);

    if (string.IsNullOrWhiteSpace(value))
    {
        throw new InvalidOperationException(
            $"Required environment variable '{name}' is missing.");
    }

    return value;
}

static async Task ConfigureApplicationLoginAsync(
    NpgsqlConnectionStringBuilder settings)
{
    var username = Required("PGAPPUSER");
    var password = Required("PGAPPPASSWORD");

    if (username != "order_app")
    {
        throw new InvalidOperationException("Unexpected username.");
    }

    using var builder = new NpgsqlCommandBuilder();
    var role = builder.QuoteIdentifier(username);
    var database = builder.QuoteIdentifier(settings.Database!);
    var passwordLiteral = "E'"
        + password.Replace("\\", "\\\\").Replace("'", "''")
        + "'";

    await using var connection = new NpgsqlConnection(settings.ConnectionString);
    await connection.OpenAsync();
    await using var transaction = await connection.BeginTransactionAsync();

    await using var exists = new NpgsqlCommand(
        "SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = @name)",
        connection, transaction);
    exists.Parameters.AddWithValue("name", username);

    if (!(bool)(await exists.ExecuteScalarAsync())!)
    {
        await using var create = new NpgsqlCommand(
            $"CREATE ROLE {role} LOGIN",
            connection, transaction);
        await create.ExecuteNonQueryAsync();
    }

    await using var command = new NpgsqlCommand($"""
        ALTER ROLE {role} LOGIN PASSWORD {passwordLiteral};
        GRANT CONNECT ON DATABASE {database} TO {role};
        GRANT USAGE ON SCHEMA public TO {role};
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {role};
        GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO {role};
        REVOKE ALL ON TABLE public."__EFMigrationsHistory" FROM {role};
        ALTER DEFAULT PRIVILEGES IN SCHEMA public
            GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO {role};
        ALTER DEFAULT PRIVILEGES IN SCHEMA public
            GRANT USAGE ON SEQUENCES TO {role};
        """, connection, transaction);

    await command.ExecuteNonQueryAsync();
    await transaction.CommitAsync();

    var appSettings = new NpgsqlConnectionStringBuilder(settings.ConnectionString)
    {
        Username = username,
        Password = password
    };

    await using var app = new NpgsqlConnection(appSettings.ConnectionString);
    await app.OpenAsync();
}
static async Task GrantAdminAsync(ApplicationDbContext database)
{
    var email = Required("ADMIN_EMAIL").Trim();
    if (!int.TryParse(Required("ADMIN_USER_ID"), out var userId) || userId <= 0)
        throw new InvalidOperationException("A positive ADMIN_USER_ID is required.");

    await using var transaction = await database.Database.BeginTransactionAsync(
        System.Data.IsolationLevel.Serializable);
    var normalizer = new UpperInvariantLookupNormalizer();
    var normalizedEmail = normalizer.NormalizeEmail(email);
    var user = await database.Users.SingleOrDefaultAsync(
        account => account.NormalizedEmail == normalizedEmail);
    if (user is null || user.UserId != userId)
        throw new InvalidOperationException("Admin email and user ID do not match an existing account.");
    var role = await database.Roles.SingleOrDefaultAsync(item => item.NormalizedName == "ADMIN");
    if (role is null)
        throw new InvalidOperationException("The Admin role must already exist.");
    var alreadyAdmin = await database.UserRoles.AnyAsync(
        item => item.UserId == user.Id && item.RoleId == role.Id);
    if (!alreadyAdmin)
    {
        database.UserRoles.Add(new IdentityUserRole<string> { UserId = user.Id, RoleId = role.Id });
        await database.SaveChangesAsync();
    }
    await transaction.CommitAsync();
    Console.WriteLine($"Admin grant verified for user ID {userId}. Already assigned: {alreadyAdmin}.");
    Console.WriteLine("Log in again to obtain a token containing the updated role.");
}

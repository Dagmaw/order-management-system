using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;

namespace OrderManagement.API.Security;

public sealed class PostgresBrowserTickets(
    IConfiguration configuration, IDataProtectionProvider keys) : ITicketStore
{
    private readonly string connectionString = configuration.GetConnectionString("DefaultConnection")
        ?? throw new InvalidOperationException("Missing Orders database connection.");
    // Why: Give browser tickets their own protection purpose.
    private readonly IDataProtector protector = keys.CreateProtector("Orders.BrowserTicket.v1");

    public async Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        // Why: Generate an unpredictable lookup key for every sign-in.
        var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await WriteAsync("""
            INSERT INTO browser_sessions VALUES (@key, @ticket, @expires)
            """, key, ticket);
        return key;
    }

    // Why: Update only an existing live session so renewal cannot recreate a revoked ticket.
    public Task RenewAsync(string key, AuthenticationTicket ticket) => WriteAsync("""
        UPDATE browser_sessions SET protected_ticket = @ticket, expires_at = @expires
        WHERE session_key = @key AND expires_at > now()
        """, key, ticket);

    public async Task<AuthenticationTicket?> RetrieveAsync(string key)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var read = new NpgsqlCommand("""
            SELECT protected_ticket FROM browser_sessions
            WHERE session_key = @key AND expires_at > now()
            """, connection);
        read.Parameters.AddWithValue("key", key);
        // Why: An absent or expired ticket means this request has no valid session.
        if (await read.ExecuteScalarAsync() is not byte[] payload) return null;
        try { return TicketSerializer.Default.Deserialize(protector.Unprotect(payload)); }
        // Why: Treat unreadable protected data as an invalid session.
        catch (CryptographicException) { return null; }
    }

    // Why: Delete the server-side ticket so a copied cookie cannot reuse that session.
    public async Task RemoveAsync(string key)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var delete = new NpgsqlCommand(
            "DELETE FROM browser_sessions WHERE session_key = @key", connection);
        delete.Parameters.AddWithValue("key", key);
        await delete.ExecuteNonQueryAsync();
    }

    private async Task WriteAsync(string sql, string key, AuthenticationTicket ticket)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var write = new NpgsqlCommand(sql, connection);
        write.Parameters.AddWithValue("key", key);
        // Why: Protect the serialized claims before writing them to SQL.
        write.Parameters.AddWithValue("ticket", protector.Protect(TicketSerializer.Default.Serialize(ticket)));
        write.Parameters.AddWithValue("expires", ticket.Properties.ExpiresUtc
            ?? throw new InvalidOperationException("Browser ticket requires an expiry."));
        await write.ExecuteNonQueryAsync();
    }
}
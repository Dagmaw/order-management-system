using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OrderManagement.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddBrowserSessions : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Store protected tickets and their expiration in the Orders database.
            migrationBuilder.Sql("""
                                 CREATE TABLE public.browser_sessions (
                                     session_key text PRIMARY KEY,
                                     protected_ticket bytea NOT NULL,
                                     expires_at timestamptz NOT NULL
                                 );

                                 -- Allow efficient cleanup queries for expired sessions.
                                 CREATE INDEX ix_browser_sessions_expiry
                                     ON public.browser_sessions (expires_at);
                                 """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Reversing this migration removes the table and its stored sessions.
            migrationBuilder.Sql("DROP TABLE public.browser_sessions;");
        }
    }
}

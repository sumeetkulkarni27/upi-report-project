using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace UpiReport;

public class Txn
{
    public int Id { get; set; }
    public string UserId { get; set; } = "";
    public string Key { get; set; } = "";
    public DateOnly Date { get; set; }
    public TimeOnly? Time { get; set; }
    public string Payee { get; set; } = "";
    public decimal Amount { get; set; }
    public bool IsCredit { get; set; }
    public string Category { get; set; } = "";
    public string? Note { get; set; }
    public string? Utr { get; set; }
    public bool Reviewed { get; set; }
}

public class UserSettings
{
    public string UserId { get; set; } = "";
    public decimal? MonthlyBudget { get; set; }
}

public class Db(DbContextOptions<Db> options) : IdentityDbContext<IdentityUser>(options)
{
    public DbSet<Txn> Txns => Set<Txn>();
    public DbSet<UserSettings> Settings => Set<UserSettings>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);
        b.Entity<Txn>().Property(t => t.UserId).HasMaxLength(450);
        b.Entity<Txn>().Property(t => t.Key).HasMaxLength(300);
        b.Entity<Txn>().Property(t => t.Payee).HasMaxLength(200);
        b.Entity<Txn>().Property(t => t.Category).HasMaxLength(40);
        b.Entity<Txn>().Property(t => t.Note).HasMaxLength(300);
        b.Entity<Txn>().Property(t => t.Utr).HasMaxLength(40);
        b.Entity<Txn>().Property(t => t.Amount).HasPrecision(18, 2);
        b.Entity<Txn>().HasIndex(t => new { t.UserId, t.Key }).IsUnique();
        // Deleting an account also deletes everything that belongs to it, in one database operation.
        b.Entity<Txn>().HasOne<IdentityUser>().WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<UserSettings>().HasOne<IdentityUser>().WithOne().HasForeignKey<UserSettings>(s => s.UserId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<UserSettings>().HasKey(s => s.UserId);
        b.Entity<UserSettings>().Property(s => s.MonthlyBudget).HasPrecision(18, 2);
    }
}

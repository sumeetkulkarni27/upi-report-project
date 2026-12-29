using System.Text.RegularExpressions;

namespace UpiReport;

public record NewTxn(string? Key, DateOnly Date, string? Payee, decimal Amount, bool IsCredit, string? Category, string? Utr, TimeOnly? Time = null);
/// <summary>Done removes a payment from the "Needs a label" queue even if its category did not change.</summary>
public record Label(string? Category, string? Note, bool Done = false);
public record Budget(decimal? Monthly);
public record TxnView(int Id, DateOnly Date, string Payee, decimal Amount, bool IsCredit, string Category, string? Note, string? Utr, bool Reviewed, TimeOnly? Time)
{
    public static TxnView From(Txn t) => new(t.Id, t.Date, t.Payee, t.Amount, t.IsCredit, t.Category, t.Note, t.Utr, t.Reviewed, t.Time);
}

public static partial class Transactions
{
    public const int MaxPerUpload = 5000;
    public const int MaxPerUser = 50_000;

    public static bool IsValid(NewTxn? t) =>
        t is not null
        && t.Amount is > 0 and < 100_000_000
        && t.Date.Year is >= 2016 and <= 2100 // UPI started in 2016.
        && !string.IsNullOrWhiteSpace(t.Key) && t.Key.Length <= 300
        && !string.IsNullOrWhiteSpace(t.Payee) && t.Payee.Length <= 200
        && t.Category is not null && Categories.All.Contains(t.Category)
        && (t.Utr is null || t.Utr.Length <= 40);

    /// <summary>A masked name such as XXXXXX1234 can stand for different people, so labels are not shared between its payments.</summary>
    public static bool IsMasked(string payee) => Masked().IsMatch(payee);

    public static bool SamePayee(Txn a, string payee, bool isCredit) =>
        a.IsCredit == isCredit && string.Equals(a.Payee, payee, StringComparison.OrdinalIgnoreCase);

    /// <summary>Returns the uploaded transactions that are not saved yet, using the user's earlier category corrections.</summary>
    public static List<Txn> Plan(string userId, IReadOnlyCollection<NewTxn> items, IReadOnlyCollection<Txn> saved)
    {
        // SQL Server ignores case in its unique index by default, so compare keys the same way here.
        var keys = saved.Select(t => t.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var learned = saved.Where(t => t.Reviewed && !IsMasked(t.Payee)).ToList();
        return items.Where(i => keys.Add(i.Key!)).Select(i => new Txn
        {
            UserId = userId, Key = i.Key!, Date = i.Date, Payee = i.Payee!, Amount = i.Amount, IsCredit = i.IsCredit, Utr = i.Utr, Time = i.Time,
            Category = learned.FirstOrDefault(t => SamePayee(t, i.Payee!, i.IsCredit))?.Category ?? i.Category!,
        }).ToList();
    }

    [GeneratedRegex(@"x{4,}|\*{3,}", RegexOptions.IgnoreCase)]
    private static partial Regex Masked();
}

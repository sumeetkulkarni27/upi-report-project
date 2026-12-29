using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace UpiReport;

public record CategoryTotal(string Category, decimal Total, int Payments, decimal PercentOfMonth);
public record MonthReport(string Month, decimal Total, int Payments, int FirstDay, int LastDay, bool MayBePartial, List<CategoryTotal> Categories);
public record CategoryChange(string Category, decimal From, decimal To, decimal Change, decimal? ChangePercent);
/// <summary>Totals for the same days of both months, so a month that is still running is compared fairly.</summary>
public record SameDays(int ThroughDay, decimal From, decimal To, decimal Change, decimal? ChangePercent);
public record MonthComparison(string FromMonth, string ToMonth, decimal From, decimal To, decimal Change, decimal? ChangePercent,
    bool MayBePartial, SameDays? SameDays, List<CategoryChange> LargestChangesFirst);
public record AllMonths(decimal Total, int Payments, decimal? AverageOfFullMonths, List<CategoryTotal> Categories);

/// <summary>
/// The figures the AI may use. All arithmetic is done here, with decimals, and never by the model.
/// It holds only months, category names and amounts: no payees, notes, reference numbers or single payments' dates,
/// apart from the first and last day that each month's data covers.
/// </summary>
public record SpendingReport(AllMonths AllMonths, List<MonthReport> Months, List<MonthComparison> Comparisons)
{
    const int MaxMonths = 24;
    /// <summary>A gap longer than this at the start or end of a month suggests a missing part of the statement.</summary>
    const int GapDays = 5;

    public static SpendingReport Build(IEnumerable<Txn> saved, DateOnly today)
    {
        var months = saved
            .GroupBy(t => new DateOnly(t.Date.Year, t.Date.Month, 1)).OrderByDescending(g => g.Key).Take(MaxMonths)
            .Select(g => (Start: g.Key, All: g.ToList(), Spend: g.Where(IsSpend).ToList())).ToList();

        var reports = months.Select(m =>
        {
            // Received money and own transfers also show that the statement covers that day.
            int first = m.All.Min(t => t.Date.Day), last = m.All.Max(t => t.Date.Day), days = DateTime.DaysInMonth(m.Start.Year, m.Start.Month);
            var running = m.Start.Year == today.Year && m.Start.Month == today.Month && today.Day < days;
            return new MonthReport(Name(m.Start), Sum(m.Spend), m.Spend.Count, first, last,
                running || first > 1 + GapDays || last < days - GapDays, ByCategory(m.Spend));
        }).ToList();

        var comparisons = new List<MonthComparison>();
        for (var i = 0; i + 1 < months.Count; i++)
        {
            var (to, from) = (reports[i], reports[i + 1]);
            var categories = to.Categories.Concat(from.Categories).Select(c => c.Category).Distinct()
                .Select(c => (Name: c, From: Of(from, c), To: Of(to, c)))
                .Select(c => new CategoryChange(c.Name, c.From, c.To, c.To - c.From, Percent(c.To - c.From, c.From)))
                .OrderByDescending(c => Math.Abs(c.Change)).ThenBy(c => c.Category, StringComparer.Ordinal).ToList();

            SameDays? same = null;
            if (to.MayBePartial)
            {
                decimal a = Sum(months[i + 1].Spend.Where(t => t.Date.Day <= to.LastDay)), b = to.Total;
                same = new SameDays(to.LastDay, a, b, b - a, Percent(b - a, a));
            }
            comparisons.Add(new MonthComparison(from.Month, to.Month, from.Total, to.Total, to.Total - from.Total,
                Percent(to.Total - from.Total, from.Total), from.MayBePartial || to.MayBePartial, same, categories));
        }

        var spend = months.SelectMany(m => m.Spend).ToList();
        var full = reports.Where(m => !m.MayBePartial).ToList();
        return new SpendingReport(
            new AllMonths(Sum(spend), spend.Count, full.Count > 0 ? Round(full.Average(m => m.Total), 2) : null, ByCategory(spend)),
            reports, comparisons);
    }

    static bool IsSpend(Txn t) => !t.IsCredit && t.Category != Categories.OwnTransfer;
    static string Name(DateOnly month) => month.ToString("MMMM yyyy", CultureInfo.InvariantCulture);
    static decimal Sum(IEnumerable<Txn> list) => list.Sum(t => t.Amount);
    static decimal Of(MonthReport month, string category) => month.Categories.FirstOrDefault(c => c.Category == category)?.Total ?? 0;
    static decimal Round(decimal value, int places) => Math.Round(value, places, MidpointRounding.AwayFromZero);
    static decimal? Percent(decimal part, decimal whole) => whole == 0 ? null : Round(part / whole * 100, 1);

    static List<CategoryTotal> ByCategory(List<Txn> spend)
    {
        var total = Sum(spend);
        return spend
            // Older data may hold a category that is not on the list. Never send its name.
            .GroupBy(t => Categories.All.Contains(t.Category) ? t.Category : "Uncategorised")
            .Select(g => new CategoryTotal(g.Key, Sum(g), g.Count(), Percent(Sum(g), total) ?? 0))
            .OrderByDescending(c => c.Total).ThenBy(c => c.Category, StringComparer.Ordinal).ToList();
    }
}

/// <summary>Finds amounts and percentages in an answer that are not in the report, so the page can warn about them.</summary>
public static partial class AnswerCheck
{
    public static List<string> Unverified(string answer, string question, SpendingReport report)
    {
        var known = new List<decimal>();
        Collect(JsonSerializer.SerializeToElement(report), known);
        known.AddRange(Number().Matches(question).Select(m => Parse(m.Value)));
        return Figure().Matches(answer)
            .Where(m =>
            {
                var text = m.Groups["amount"].Success ? m.Groups["amount"].Value : m.Groups["percent"].Value;
                var value = Parse(text);
                // An answer may round to whole rupees or whole percent, and says "₹300 less" for a change of -300.
                return !known.Any(k => Math.Abs(Math.Abs(k) - value) <= (text.Contains('.') ? 0.05m : 0.5m));
            })
            .Select(m => m.Value.Trim()).Distinct().ToList();
    }

    static void Collect(JsonElement element, List<decimal> into)
    {
        if (element.ValueKind == JsonValueKind.Number) into.Add(element.GetDecimal());
        else if (element.ValueKind == JsonValueKind.Array) foreach (var e in element.EnumerateArray()) Collect(e, into);
        else if (element.ValueKind == JsonValueKind.Object) foreach (var p in element.EnumerateObject()) Collect(p.Value, into);
    }

    static decimal Parse(string text) =>
        decimal.TryParse(text.Replace(",", ""), NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var value) ? value : -1;

    const string Digits = @"\d[\d,]*(?:\.\d+)?";
    [GeneratedRegex(Digits)] private static partial Regex Number();
    [GeneratedRegex($@"(?:₹|\bINR|\bRs\.?)\s*[-−]?(?<amount>{Digits})(?:\s*(?:lakh|crore|k|L|Cr)\b)?|(?<percent>{Digits})\s*(?:%|per ?cent\b)", RegexOptions.IgnoreCase)]
    private static partial Regex Figure();
}

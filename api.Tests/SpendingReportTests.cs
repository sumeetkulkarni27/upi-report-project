using Xunit;

namespace UpiReport.Tests;

public class SpendingReportTests
{
    static readonly DateOnly Later = new(2027, 3, 1);
    static Txn T(int month, int day, decimal amount, string category = "Food", bool credit = false) =>
        new() { Date = new DateOnly(2026, month, day), Amount = amount, Category = category, IsCredit = credit, Payee = "Secret Payee", Note = "secret note", Utr = "412345678901" };

    [Fact]
    public void Compares_months_and_puts_the_largest_change_first()
    {
        var r = SpendingReport.Build([T(10, 1, 100), T(10, 31, 300, "Travel"), T(11, 1, 150.55m), T(11, 30, 80, "Travel"), T(11, 15, 40, "Rent")], Later);
        var c = Assert.Single(r.Comparisons);
        Assert.Equal(("October 2026", "November 2026", 400m, 270.55m, -129.45m), (c.FromMonth, c.ToMonth, c.From, c.To, c.Change));
        Assert.Equal<decimal?>(-32.4m, c.ChangePercent);
        Assert.Equal("Travel -220 -73.3|Food 50.55 50.6|Rent 40 ",
            string.Join('|', c.LargestChangesFirst.Select(x => FormattableString.Invariant($"{x.Category} {x.Change} {x.ChangePercent}"))));
        Assert.Equal(false, c.MayBePartial);
        Assert.Null(c.SameDays);
        Assert.Equal<decimal?>(335.28m, r.AllMonths.AverageOfFullMonths);
    }

    [Fact]
    public void Leaves_out_received_money_and_own_transfers_but_uses_their_dates()
    {
        var r = SpendingReport.Build([T(11, 1, 999, credit: true), T(11, 10, 100), T(11, 30, 5000, "Own transfer")], Later);
        var m = Assert.Single(r.Months);
        Assert.Equal((100m, 1, 1, 30, false), (m.Total, m.Payments, m.FirstDay, m.LastDay, m.MayBePartial));
    }

    [Fact]
    public void A_running_month_is_partial_and_is_also_compared_over_the_same_days()
    {
        var r = SpendingReport.Build([T(11, 1, 100), T(11, 12, 50), T(11, 29, 900), T(12, 1, 200), T(12, 12, 100)], new DateOnly(2026, 12, 13));
        var c = Assert.Single(r.Comparisons);
        Assert.Equal(true, c.MayBePartial);
        Assert.Equal(new SameDays(12, 150, 300, 150, 100.0m), c.SameDays);
        Assert.Equal<decimal?>(1050m, r.AllMonths.AverageOfFullMonths);
    }

    [Theory]
    [InlineData(6, 25, false)]
    [InlineData(7, 30, true)]
    [InlineData(1, 24, true)]
    public void A_long_gap_at_either_end_marks_a_month_as_partial(int first, int last, bool partial) =>
        Assert.Equal(partial, Assert.Single(SpendingReport.Build([T(11, first, 1), T(11, last, 1)], Later).Months).MayBePartial);

    [Fact]
    public void Copes_with_no_data_and_with_a_month_that_had_no_spending()
    {
        Assert.Empty(SpendingReport.Build([], Later).Months);
        var c = Assert.Single(SpendingReport.Build([T(10, 5, 9, credit: true), T(11, 5, 10)], Later).Comparisons);
        Assert.Equal(10m, c.Change);
        Assert.Null(c.ChangePercent);
    }

    [Fact]
    public void Never_contains_private_details_or_an_unknown_category_name()
    {
        var json = System.Text.Json.JsonSerializer.Serialize(SpendingReport.Build([T(11, 5, 10, "Ramesh")], Later));
        Assert.Contains("Uncategorised", json);
        foreach (var secret in new[] { "Ramesh", "Secret", "secret", "4123" }) Assert.Equal(false, json.Contains(secret));
    }

    [Theory]
    [InlineData("Travel fell by ₹220, or 73%, from ₹300 to ₹80.", "")]
    [InlineData("Travel fell by 73.3% and food rose by ₹50.55.", "")]
    [InlineData("You are ₹5,000 under your limit.", "")]
    [InlineData("You spent ₹999 and saved 12%.", "₹999|12%")]
    [InlineData("You spent ₹1.2 lakh.", "₹1.2 lakh")]
    [InlineData("In November 2026 you made 3 payments.", "")]
    public void Finds_figures_that_are_not_in_the_report(string answer, string expected)
    {
        var r = SpendingReport.Build([T(10, 1, 100), T(10, 31, 300, "Travel"), T(11, 1, 150.55m), T(11, 30, 80, "Travel"), T(11, 15, 40, "Rent")], Later);
        Assert.Equal(expected, string.Join('|', AnswerCheck.Unverified(answer, "Am I under 5000?", r)));
    }
}

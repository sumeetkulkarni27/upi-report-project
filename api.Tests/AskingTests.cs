using Xunit;

namespace UpiReport.Tests;

public class AskingTests
{
    static readonly Txn[] Saved =
    [
        new() { Key = "SAMPLE0001", Payee = "Ramesh Kirana Store", Utr = "412345678901", Note = "gift for sister" },
        new() { Key = "SAMPLE0002", Payee = "Food Court" },
        new() { Key = "SAMPLE0003", Payee = "सुनील" },
    ];

    [Theory]
    [InlineData("How much did I give Ramesh?")]
    [InlineData("total at RAMESH kirana store")]
    [InlineData("What about Food Court?")]
    [InlineData("How much to सुनील")]
    [InlineData("What was SAMPLE0002?")]
    [InlineData("What was 412345678901?")]
    [InlineData("Who is 98765 43210?")]
    [InlineData("What did I pay demo@upi?")]
    [InlineData("How much was the gift for sister?")]
    public void Blocks_private_details(string question) => Assert.NotNull(Asking.BlockReason(question, Saved));

    [Theory]
    [InlineData("How much on food in November 2026?")]
    [InlineData("Why was this month higher than October?")]
    [InlineData("Was groceries over 1,00,000?")]
    [InlineData("Did I spend more than 25000 on kirana store shopping?")]
    public void Allows_ordinary_questions(string question) => Assert.Null(Asking.BlockReason(question, Saved));
}

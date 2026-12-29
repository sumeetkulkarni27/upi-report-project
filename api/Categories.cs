namespace UpiReport;

/// <summary>
/// The only category names the API accepts. Category names are sent to the AI, so free text here
/// could leak a payee name. Keep this list in step with web/src/app/categories.ts.
/// </summary>
public static class Categories
{
    public const string OwnTransfer = "Own transfer";

    public static readonly IReadOnlySet<string> All = new HashSet<string>
    {
        "Food", "Groceries", "Travel", "Shopping", "Bills and recharge", "Rent", "Health",
        "Education", "Entertainment", "People and shops", "Uncategorised", OwnTransfer,
    };
}

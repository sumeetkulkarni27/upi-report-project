using System.Text.Json;
using System.Text.RegularExpressions;

namespace UpiReport;

public record Ask(string? Question, bool Consent);

/// <summary>Everything that decides what may be sent to the AI is in this file.</summary>
public static partial class Asking
{
    const string SystemPrompt =
        "Answer questions about the user's spending using only the supplied report, in INR. " +
        "Every total, average, difference and percentage you need is already calculated in it. Copy those figures exactly. " +
        "Never add, subtract, average or estimate figures yourself. Write amounts in full, such as ₹1,250, not in lakh or k. " +
        "Changes are the later month minus the earlier one, so a positive change means more was spent. " +
        "If a month has MayBePartial true, say that its data may be incomplete, and prefer SameDays when it is given. " +
        "The report cannot show why spending changed, only which categories changed. " +
        "If the report cannot answer, say so. No investment advice. Be brief and use plain text.";

    // Ordinary words that also appear in shop names. They must not block a question on their own.
    static readonly HashSet<string> Common = new(StringComparer.OrdinalIgnoreCase)
    {
        "about", "all", "and", "average", "bank", "bill", "bills", "book", "books", "bus", "cafe", "card", "cash", "chai", "coffee", "college",
        "company", "compare", "cost", "credit", "daily", "day", "debit", "doctor", "electricity", "enterprise", "enterprises",
        "food", "for", "from", "fuel", "gas", "general", "grocery", "hospital", "hotel", "house", "india", "indian", "kirana", "last", "less",
        "limited", "ltd", "market", "mart", "medical", "milk", "mobile", "money", "month", "monthly", "more", "most", "movie", "new", "online",
        "paid", "pay", "payment", "payments", "petrol", "pharmacy", "phone", "pvt", "recharge", "restaurant", "saving", "savings",
        "school", "service", "services", "shop", "shops", "spend", "spending", "spent", "stall", "store", "stores", "super", "tea", "the",
        "ticket", "total", "traders", "upi", "week", "with", "year",
        "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
    };

    static readonly HashSet<string> CategoryWords =
        Categories.All.SelectMany(Words).ToHashSet(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// Returns why a question must not be sent, or null if it looks safe. It cannot catch misspelt names
    /// or names that are not in the user's saved transactions.
    /// </summary>
    public static string? BlockReason(string question, IEnumerable<Txn> saved)
    {
        if (LongNumber().IsMatch(question) || question.Contains('@'))
            return "Your question seems to include a phone number, UPI ID or reference number. Remove it and ask again.";

        var asked = Words(question).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var askedText = $" {string.Join(' ', Words(question))} ";
        foreach (var t in saved)
        {
            var payeeWords = Words(t.Payee).ToList();
            var name = payeeWords.FirstOrDefault(w => w.Length >= 3 && !Common.Contains(w) && !CategoryWords.Contains(w) && asked.Contains(w));
            if (name is null && payeeWords.Count > 1 && !payeeWords.All(CategoryWords.Contains) && ContainsPhrase(askedText, payeeWords)) name = t.Payee;
            if (name is not null)
                return $"Your question includes “{name}”, which is part of a saved payee name. Ask about a category instead.";
            if (ContainsWord(question, t.Key) || ContainsWord(question, t.Utr))
                return "Your question includes a reference number. Remove it and ask again.";
            var noteWords = Words(t.Note ?? "").ToList();
            if (noteWords.Count > 1 && ContainsPhrase(askedText, noteWords))
                return "Your question repeats one of your notes. Reword it and ask again.";
        }
        return null;
    }

    /// <summary>The full request body for the Anthropic Messages API. Nothing else is sent.</summary>
    public static object RequestBody(string model, string question, SpendingReport report) => new
    {
        model,
        max_tokens = 1000,
        system = SystemPrompt,
        messages = new[] { new { role = "user", content = $"Report: {JsonSerializer.Serialize(report)}\nQuestion: {question}" } },
    };

    public static string AnswerText(JsonElement response) => string.Concat(response.GetProperty("content").EnumerateArray()
        .Where(b => b.GetProperty("type").GetString() == "text").Select(b => b.GetProperty("text").GetString()));

    static IEnumerable<string> Words(string text) => Word().Matches(text).Select(m => m.Value);
    static bool ContainsPhrase(string askedText, IEnumerable<string> words) =>
        askedText.Contains($" {string.Join(' ', words)} ", StringComparison.OrdinalIgnoreCase);
    static bool ContainsWord(string question, string? value) =>
        value is { Length: >= 6 } && question.Contains(value, StringComparison.OrdinalIgnoreCase);

    [GeneratedRegex(@"[\p{L}\p{M}\p{N}]+")]
    private static partial Regex Word();
    // Nine or more digits, also when split by spaces or dashes, but not an amount such as 12,34,567.
    [GeneratedRegex(@"\d(?:[ -]?\d){8,}")]
    private static partial Regex LongNumber();
}

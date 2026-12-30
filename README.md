# UPI Spending Report

Angular 22, ASP.NET Core 10 Minimal APIs, EF Core 10 and SQL Server / Azure SQL.

PDFs are read in the browser. The API stores each user's transactions: date, time, payee, amount, category, note and UTR.
It also stores a monthly budget for each user.

The page shows category, payee, weekday, daily and monthly charts, a budget, a "Needs a label" queue, search and CSV export.

## Run locally

You need the .NET 10 SDK, Node 22.22.3+ or 24.15+, and SQL Server or LocalDB.

The first time only, create the database migration and commit the new `api/Migrations` folder:

&#x20;   dotnet tool install --global dotnet-ef --version "10.\*"
    cd api
    dotnet ef migrations add Initial


If you ran an earlier version, delete its local `UpiReport` database first. It was made without migrations, so they cannot update it.

Start the API. It creates or updates the local database by itself:

&#x20;   dotnet run


In a second terminal:

&#x20;   cd web
    npm ci
    npm start


Open http://localhost:4200.

On Linux or macOS, set your own SQL Server connection first:

&#x20;   cd api
    dotnet user-secrets set "ConnectionStrings:Db" "<connection string>"


## Test

&#x20;   cd web \&\& npm test
    cd api.Tests \&\& dotnet test


The API tests use in-memory SQLite and a fake AI server. They need no SQL Server and no key.

## Where things are

* `web/src/app/store.ts` holds the user's data and every action that changes it.
* Each `\*.component.ts` is one part of the page: sign-in, cover, upload, label queue, charts, ask and ledger.
* `parser.ts`, `categories.ts` and `summary.ts` are plain functions with tests.
* `api/Asking.cs` decides what may be sent to the AI.

## AI answers

Create a key in the Anthropic Console (usage is billed) :

&#x20;   cd api
    dotnet user-secrets set "Anthropic:ApiKey" "<your key>"


`api/SpendingReport.cs` calculates every total, average, difference and percentage. The model is told to copy them and never to
calculate. The page warns about any amount in an answer that is not in the report.

The API sends only that report (months, category names, amounts, counts, and the first and last day of data in each month) and the
typed question, and only with consent. It blocks questions that contain a saved payee's name, a phone number, a UPI ID or a
reference number. It cannot catch misspelt names or names that are not in saved transactions. Each user can ask 10 questions an hour.

## Security

* Sign-in uses an HttpOnly, SameSite=Strict cookie. Five wrong passwords lock an account for five minutes.
* Sign-in is limited to 20 requests a minute per address, and the rest of the API to 300 a minute per user.
* Deleting an account needs the password and removes all of that user's data.
* Categories must be on the fixed list in `api/Categories.cs`. Keep it in step with `web/src/app/categories.ts`.

## 


# Deploy to Azure App Service and Azure SQL

The API also serves the Angular app, so there is one App Service and one address. No password or key is stored in the code,
in Git or in App Service settings:

- The app signs in to Azure SQL with its managed identity.
- The Anthropic key is in Key Vault. App Service reads it from there.

These steps were written from Microsoft's documentation. They have not been run against a real Azure account.
App Service, Azure SQL, Key Vault and Anthropic usage can all cost money. Check the prices first.

## You need

An Azure subscription, the [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli), the .NET 10 SDK, Node 22.22.3+ or 24.15+,
and the EF tool: `dotnet tool install --global dotnet-ef --version "10.*"`.

The commands are for **PowerShell**. Run them from the project's main folder.

## 1. Check the project first

    cd api.Tests; dotnet test; cd ..

If `api/Migrations` does not exist yet, create it once and commit it:

    cd api; dotnet ef migrations add Initial; cd ..

## 2. Choose names

The app, SQL server and vault names must be unique in all of Azure. Replace `yourname`.

    $rg = "upi-report"
    $location = "centralindia"
    $app = "upi-report-yourname"
    $sql = "upi-sql-yourname"
    $vault = "upi-kv-yourname"
    az login
    az group create --name $rg --location $location

## 3. Create the database

You become the database administrator with your Microsoft account. No SQL password exists.

    $me = az ad signed-in-user show --query id -o tsv
    $myName = az ad signed-in-user show --query userPrincipalName -o tsv
    az sql server create --name $sql --resource-group $rg --location $location --enable-ad-only-auth --external-admin-principal-type User --external-admin-name $myName --external-admin-sid $me
    az sql db create --name UpiReport --server $sql --resource-group $rg --edition GeneralPurpose --family Gen5 --capacity 1 --compute-model Serverless --auto-pause-delay 60 --backup-storage-redundancy Local

Let Azure services, including your app, reach the server:

    az sql server firewall-rule create --name AllowAzure --server $sql --resource-group $rg --start-ip-address 0.0.0.0 --end-ip-address 0.0.0.0

This rule lets any Azure service try to connect, but it must still sign in. For stricter access, use a private endpoint.

## 4. Create the app

    az appservice plan create --name "$app-plan" --resource-group $rg --is-linux --sku B1
    az webapp create --name $app --plan "$app-plan" --resource-group $rg --runtime "DOTNETCORE:10.0"
    az webapp update --name $app --resource-group $rg --https-only true
    az webapp config set --name $app --resource-group $rg --min-tls-version 1.2 --ftps-state Disabled --always-on true
    az webapp identity assign --name $app --resource-group $rg

If the runtime name is refused, find the current one with `az webapp list-runtimes --os-type linux --runtime dotnet`.

## 5. Create the tables and let the app use them

Make a script from the migrations and read it before you run it:

    cd api; dotnet ef migrations script --idempotent --output ../migrate.sql; cd ..

In the Azure portal, open the `UpiReport` database, choose **Query editor** and sign in with Microsoft Entra. If it asks,
allow your own IP address. Run the contents of `migrate.sql`. Then run this, with your app's name in both places:

    CREATE USER [upi-report-yourname] FROM EXTERNAL PROVIDER;
    ALTER ROLE db_datareader ADD MEMBER [upi-report-yourname];
    ALTER ROLE db_datawriter ADD MEMBER [upi-report-yourname];

The app can read and write rows but cannot change tables. That is why it does not run migrations itself in Azure.

## 6. Store the Anthropic key

Skip this step to run without AI answers.

    az keyvault create --name $vault --resource-group $rg --location $location --enable-rbac-authorization true
    $vaultId = az keyvault show --name $vault --query id -o tsv
    az role assignment create --role "Key Vault Secrets Officer" --assignee-object-id $me --assignee-principal-type User --scope $vaultId
    $appId = az webapp identity show --name $app --resource-group $rg --query principalId -o tsv
    az role assignment create --role "Key Vault Secrets User" --assignee-object-id $appId --assignee-principal-type ServicePrincipal --scope $vaultId

Add the secret in the portal, so the key does not stay in your command history: open the vault, choose **Secrets**, then
**Generate/Import**. Name it `AnthropicApiKey`. A new role can take a few minutes to work.

## 7. Settings

Create `settings.json` outside the project folder, with your own names. It holds no secrets:

    [
      { "name": "ConnectionStrings__Db", "value": "Server=tcp:upi-sql-yourname.database.windows.net,1433;Database=UpiReport;Authentication=Active Directory Default;Encrypt=True;Connection Timeout=60" },
      { "name": "Anthropic__ApiKey", "value": "@Microsoft.KeyVault(SecretUri=https://upi-kv-yourname.vault.azure.net/secrets/AnthropicApiKey/)" },
      { "name": "ASPNETCORE_FORWARDEDHEADERS_ENABLED", "value": "true" },
      { "name": "KeyFolder", "value": "/home/keys" }
    ]

If you skipped step 6, leave out the `Anthropic__ApiKey` line. Then:

    az webapp config appsettings set --name $app --resource-group $rg --settings "@../settings.json"

**Do not leave out `ASPNETCORE_FORWARDEDHEADERS_ENABLED`.** Without it every visitor seems to have the same address, so one
person could use up the sign-in limit for everybody.

## 8. Build and deploy

    cd web; npm ci; npm test; npm run build:api; cd ..
    dotnet publish api -c Release -o publish
    tar -a -c -f app.zip -C publish .
    az webapp deploy --name $app --resource-group $rg --src-path app.zip --type zip

Use `tar` as shown. Some versions of `Compress-Archive` write Windows paths that Linux cannot read.

## 9. Check it

1. `https://<app>.azurewebsites.net/healthz` shows `ok`.
2. Create an account, add `web/fixtures/phonepe-style-sample.pdf` and check that November 2026 shows ₹6,498.
3. Reload the page. You should still be signed in.
4. Ask one AI question.
5. Delete that account.

Then turn on the health check in the portal: **Monitoring > Health check**, with the path `/healthz`.

If something fails, read the log with `az webapp log config --name $app --resource-group $rg --application-logging filesystem --level warning`
and then `az webapp log tail --name $app --resource-group $rg`.

## Later updates

1. If the tables changed, add a migration, make a new `migrate.sql` and run it **before** you deploy.
2. Repeat step 8.

## Good to know

- The serverless database pauses when idle, so the first visit afterwards can take up to a minute.
- Request limits are kept in memory. If you run more than one instance, each has its own count.
- `KeyFolder` keeps the keys behind sign-in cookies in the app's permanent storage. Without it, a restart can sign everyone out.
  The key files are not encrypted, so give access to the app's files only to people you trust.

## Remove everything

    az group delete --name upi-report

This permanently deletes the app and the database with all users' data.

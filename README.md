# SMW_WAREHOUSE

Mobile-first phone cover inventory for Selection Mobile World. Search compatible models, track stock across all the boxes, and manage owner and staff access, stock history, and CSV imports and exports. Built with React, TypeScript, and Supabase.

The frontend uses Vite and Tailwind CSS and is ready for Cloudflare Pages. Supabase provides sign-in, stock records, and live updates.

## Open the sample website from CMD

Use Node.js 22.12 or newer and run these commands in Command Prompt.

```cmd
cd /d "D:\Projects\Shop WareHouse"
npm ci
npm run demo
```

Open [http://localhost:5174](http://localhost:5174). The sample inventory opens as the owner. Use **Log out** to switch to the sample staff account. Demo changes are stored in this browser. Registration and password reset use the connected website.

## Connect your shop database

1. Create a separate Supabase project for Selection Mobile World. Keep the Email provider enabled for password sign-in. In the Auth settings, turn off **Allow new users to sign up** and **Allow anonymous sign-ins**, and set the minimum password length to 8 characters. Staff join through the website’s registration form. [Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration)
2. In CMD, sign in to the CLI and link the new project. Replace `YOUR_PROJECT_REF` with the project reference shown in Supabase. Review the project and migration list when the CLI asks for confirmation.

   ```cmd
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --remote
   npx supabase functions deploy register-staff
   npx supabase functions deploy reset-staff-password
   ```

   The migrations create the five boxes, database permissions and stock functions. The separate Edge Functions handle staff registration and password resets. [Supabase migration guide](https://supabase.com/docs/guides/local-development/database-migrations)

3. Open the frontend settings file in your editor. The command creates a blank copy if needed. Fill in the project URL and its **publishable** key from the project dashboard.

   ```cmd
   if not exist .env.local copy .env.example .env.local
   code .env.local
   ```

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

4. Create the owner account once. Copy the owner template and fill in your name, 10-digit phone number, password, project URL and Supabase **secret** key. Save the password somewhere private. For a password containing spaces or `#`, quote the value in the file.

   ```cmd
   copy .env.owner.example .env.owner
   code .env.owner
   npm run setup:owner
   ```

   Keep the secret key in `.env.owner` while running the setup. The Edge Functions get their project keys from Supabase. Cloudflare and `.env.local` need only the public frontend settings. [Supabase API keys](https://supabase.com/docs/guides/api/api-keys)

5. Stop the demo with **Ctrl+C** if it’s running. Run `npm run dev`, sign in with your owner phone number and password, and set a fresh registration code under **Manage → Registration code**. Share it with the staff you know. Each staff member can then register with their own phone number and password. The phone number is a login identifier, so check it with the staff member when handing out the code.

## Import stock

In **Manage → Stock CSV**, download the template or use the sample CSV in a test project. Keep the column names in this order. [Sample stock file](samples/sample-stock.csv)

```csv
box,model,compatible_models,quantity
```

Use box numbers 1–5 and whole-number quantities, including zero. Separate compatible names with semicolons. Preview and correct any errors before importing. Import creates new items in a single transaction, so existing items with matching names or compatibility labels are flagged. To add to an existing item, use **Add stock**.

An undo reverses the recorded change. Undoing the creation of an item sets it to zero if the quantity has stayed untouched. If another stock update came after creation, use a stock adjustment. Staff can undo their own stock updates from **My changes**.

## Deploy to Cloudflare Pages

1. Keep the production project’s URL and publishable key in `.env.local`, then run `npm run build` from CMD.
2. In Cloudflare, go to **Workers & Pages** and create a **Pages** project with **Direct Upload**. Upload the generated `dist` directory as the website. The website gets a `pages.dev` address. Repeat the build and upload when updating the website. [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
3. If you prefer Git builds, create a Git-connected Pages project. Choose `npm run build` as the build command, `dist` as the output directory and Node.js 22.12 or newer. Add the two `VITE_SUPABASE_…` settings to the Cloudflare build. Leave the root directory at its default when the shop project is at the root of its own repository. [Cloudflare Pages build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/)

## Check it before using real stock

- Run `npm test` and `npm run build`.
- Register a test staff account with a wrong code and confirm the app rejects it. Then register with the correct code and check the staff account can open Stock and My changes.
- Add a model with a compatible name and search by that second name. With quantity 2, decrease by 1 from each of two signed-in phones. Both phones should show 0, and the owner’s History should show the two changes with their authors.
- Disable your test staff account while its phone is signed in. Subsequent database requests should be denied. The open screen checks access on focus and every 15 seconds while visible.
- Preview a CSV with a duplicate or negative quantity, then test a clean CSV and export.

Export stock weekly and keep the files somewhere private. The CSV backs up model names, compatibility and quantities. For audit history and account data, use Supabase’s database backup instructions. Free projects can pause after low activity over a week and the Free plan excludes automatic backups. [Project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [CLI backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)

# Shree Umiya Yarn phone apps

Two apps built from this one Expo (React Native) project, both connected to the YarnFlow ERP server:

| | Customer app | Sales app |
|---|---|---|
| Name on the phone | Shree Umiya Yarn | Umiya Sales |
| Who uses it | Parties (customers) | Staff (sales persons, admins) |
| Sign-in | Mobile number on the party + 6-digit code (SMS or WhatsApp) | ERP email and password |
| Android / iOS id | `in.shreeumiyayarn.customer` | `in.shreeumiyayarn.sales` |
| Build setting | `APP_VARIANT=customer` | `APP_VARIANT=sales` |

## What each app does

**Customer app**
- **Log in, OTP, Open an account.** A new-customer request goes to the ERP's New Customer Requests.
- **Home:** outstanding (the same balance as the ledger), today's rates, orders in progress, recent orders.
- **Rates:** today's published Daily Rate List (never the minimum rate). Tap ＋ to add a rate line to the order.
- **Place an order:** kg per item, with an optional offer below today's rate.
  - **Review:** the ERP prices the order, with GST, and says whether it needs approval.
  - **Place:** a real Sales Order in the **APP ORDER** series (APP00001/26-27), waiting for approval.
  - If the same order is placed again within 10 minutes, the app asks before placing it.
  - The customer can cancel an order while it waits for approval.
- **Orders:** in progress, dispatched or cancelled, each with its history and the bills made from it.
- **Bills:** paid or still to pay, with transporter and LR; tap a bill for its PDF (the ERP's own print).
- **Account:** firm details, Outstanding, Ledger (opening, entries, running balance, closing), switch firm (one mobile, several firms), log out.
- **Notifications:** order approved or rejected (with the reason), and today's rates published.

**Sales app** (Home as in the design)
- **Home:** saudas waiting for approval, with tags for rate offers, over credit limit and overdue. Also booked today, overdue to collect, the month's kg target, and today's follow-ups with a call button.
- **Approvals:** filter by Offers, Over limit or Overdue. **Review** shows each line against today's rate and the minimum rate, the party's balance before and after the sauda, the credit limit, the overdue amount and the last bills. **Approve**, or **Reject** with a reason the customer sees.
- **Customers:** search parties. Each party shows balance, credit, bills to collect and recent saudas, with Call, WhatsApp and Book a sauda buttons.
- **Collections:** overdue parties, oldest first, one tap to call.
- **Rates:** today's rates with the minimum rate.
- **Stock:** free kg by item, brand and grade, after what is held for dispatches. Cost is shown to admins only.
- **Book a sauda:** for a party, from today's rates. A rate below the minimum, or a party over its credit limit, sends the sauda for approval.
- **Notifications:** a new order waiting for approval goes to the party's sales person and to the approvers.

Whose figures the Sales app shows:
- A user linked to a sales person sees that sales person's parties.
- An admin, or a user not linked to any sales person, sees the whole company.

## Run it on your computer

```bash
cd mobile
npm install
API_URL=http://<your-computer-ip>:4000 npm run customer   # or: npm run sales
```

Install **Expo Go** on your phone and scan the QR code. The phone and the computer must be on the same Wi-Fi.
Use your computer's IP address, not `localhost`, because the phone must be able to reach the ERP server.

## Build the apps

Easiest, on the Mac: double-click **`Build phone apps.command`** in the YarnFlow folder. It asks for the ERP's
address, signs in to Expo (your own account, once), and builds both Android test apps (APK) in Expo's cloud,
about 15 minutes. It prints a link for each; open it on the phone to install.

By hand:

You need an Expo account (free) and `npx eas-cli@latest login`. Builds run in Expo's cloud, so no Mac is needed for the iPhone build.

1. In `eas.json`, set `API_URL` to the ERP's address, e.g. `https://erp.shreeumiyayarn.com`.
2. Run `npx eas-cli@latest init` once. Then set `EAS_PROJECT_ID` (shown by `init`) for the builds; push notifications need it.
3. Android test builds (an APK you can share by link and install directly):
   ```bash
   npm run build:customer:apk
   npm run build:sales:apk
   ```
4. Store builds:
   ```bash
   npm run build:customer
   npm run build:sales
   ```
   Then submit them with `npx eas-cli@latest submit --profile customer` (or `sales`).
   - Google Play: $25 once.
   - Apple App Store: $99 a year.
5. Fixes after release go to the phones without a store review:
   ```bash
   npm run update:customer
   npm run update:sales
   ```

## Settings on the ERP server (`deploy/.env`)

| Setting | What it does |
|---|---|
| `MSG91_AUTHKEY`, `MSG91_OTP_TEMPLATE` | "Send OTP" by SMS through MSG91 (needs a DLT OTP template). Without them, codes go on WhatsApp. |
| WhatsApp settings in the ERP | Codes on WhatsApp. With the official API, press **Submit templates** once so Meta approves the login-code template `yf_login_otp`. |
| `EXPO_ACCESS_TOKEN` | Only if "enhanced push security" is turned on in Expo. |
| `PORTAL_COMPANY_ID` | The company group new-customer requests go to. |
| `APP_DEMO_LOGINS`, `APP_DEMO_CODE`, `APP_DEMO_UNTIL` | Testing before codes are sent: the listed numbers (comma-separated) sign in with the 6-digit code, nothing is sent, until the date (YYYY-MM-DD). All three are needed. Remove them once real codes go out. |

Never set `PORTAL_OTP_DEV` on the real server: it is for test servers only, and is ignored in production.

## Code layout

```
app.config.ts        the two variants (name, icon, ids, API_URL)
src/app/customer/    Customer app screens   (login, otp, kyc, (tabs)/home|rates|orders|bills|account, order/…, ledger, outstanding, firm)
src/app/sales/       Sales app screens      (login, company, (tabs)/home|approvals|customers|collections|rates|stock, review/[id], party/[id], book, profile)
src/lib/             API client, sign-in session, data hook, basket, formats (₹ lakhs, kg, dates), push, PDF
src/ui/              design kit (text, buttons, inputs, cards, tags, rows, icons, tab bar, sheets)
src/theme/           the designs' light and dark colours
```

Checks: `npm run typecheck` and `npm run lint`. The server's tests for the apps are in `server/test/apps.test.ts`.

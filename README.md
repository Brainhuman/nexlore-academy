# NEXLORE Academy

A Persian RTL academy website starter with:
- Premium navy/blue/gold responsive design and supplied logo
- English, German, French and Korean course cards
- Four-step teacher matching flow and 10 sample teacher profiles
- Registration/login with PostgreSQL persistence
- Google sign-in integration (Google Identity Services)
- Consultation request storage
- Admin dashboard protected by server-side credentials
- Zarinpal payment request + verification flow (requires merchant configuration)

## Requirements
- Node.js 20+
- PostgreSQL database
- A public HTTPS domain for production Google sign-in and payment callbacks

## Run locally
1. Install PostgreSQL and create a database, e.g. `nexlore`.
2. Copy `.env.example` to `.env`.
3. Fill in `DATABASE_URL`, a long random `JWT_SECRET`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD`.
4. Run:
   ```bash
   npm install
   npm start
   ```
5. Open `http://localhost:3000`.

The server creates the required tables automatically at startup.

## Google sign-in setup
1. In Google Cloud Console, create an OAuth 2.0 Client ID of type **Web application**.
2. Add your production domain to Authorized JavaScript origins (and localhost for development).
3. Put the Client ID in `GOOGLE_CLIENT_ID` in `.env`.
4. Restart the server. Google sign-in will then appear in the registration dialog.

Do not put a Google client secret in frontend code. This implementation verifies the Google ID token on the server.

## Zarinpal payment setup
1. Obtain a merchant ID from your Zarinpal merchant account.
2. Set `ZARINPAL_MERCHANT_ID`, `APP_URL`, and `ZARINPAL_SANDBOX`.
3. Use sandbox mode while testing. Switch sandbox off only after your merchant account is approved and production callback/domain settings are complete.
4. The current example sends amounts in **rial**. Confirm the currency unit and final pricing with the payment provider before production.

Payment is deliberately disabled until a merchant ID is configured. No real bank payment can be initiated from an unconfigured project.

## Admin security
Set the admin username/password in `.env`. Credentials are never placed in browser JavaScript. The admin session is an HTTP-only cookie and admin data endpoints require a signed admin token. Use a unique password and keep `.env` private. Add HTTPS, backups, access logging, and stronger role/permission controls before production.

## Important production checklist
- Configure PostgreSQL backups and a managed database.
- Set `NODE_ENV=production`, `APP_URL` to your HTTPS domain, and a long random `JWT_SECRET`.
- Configure Google OAuth allowed origins.
- Configure and test payment gateway in sandbox, including successful, failed, and duplicate callbacks.
- Add CSRF protection, email/phone verification, privacy policy, terms, and retention policy.
- Confirm course pricing and payment currency. The sample prices in this project are entered as rial values for the payment API.
- Replace sample teacher bios/profiles with real, approved instructor information.
- Add proper booking/availability management before promising specific trial-session slots.

## Image assets
The uploaded Nexlore logo is copied to `public/assets/nexlore-logo.jpg`. Course photographs use remote Unsplash image URLs and therefore require an internet connection.

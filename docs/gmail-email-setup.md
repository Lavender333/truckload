# Truckload Gmail setup (no purchased domain)

The optional Google Apps Script mail bridge sends the branded welcome, invitation
and support-copy emails from **truckload464@gmail.com** using Gmail. The existing
Resend integration is retained for installations that already use it. Gmail is the default. Set TRUCKLOAD_MAIL_PROVIDER=resend or auth only for an explicitly chosen legacy provider. Existing provider attempts
remain readable.

## Connect the account once

1. Sign in to [Google Apps Script](https://script.google.com/home) as the dedicated
   Truckload Gmail account. Create a new standalone project named Truckload Email.
2. Copy `integrations/gmail/Code.gs` into Code.gs. In Project Settings enable Show
   appsscript.json manifest and replace that manifest with
   `integrations/gmail/appsscript.json`. Enable the Gmail advanced service (Gmail API v1)
   if not already enabled. The script requests send and read-only Gmail scopes;
   Google grants read-only access to the whole dedicated mailbox, but the implementation
   queries only mailer-daemon delivery reports and does not return message content.
3. Set the Script Property `TRUCKLOAD_GMAIL_SECRET` to a unique, randomly generated
   32+ character shared secret. Do not put secrets in the source or in chat.
4. Deploy > New deployment > Web app. Execute as **Me** (truckload464@gmail.com),
   access **Anyone** so the Supabase server can call it. Authorize Gmail on Google's
   consent screen. Public accessibility does not allow sending mail without a valid
   HMAC, fresh timestamp and matching account. The script exposes only send, delivery
   status, and health actions.
5. In Supabase > Edge Functions > Secrets, securely set `TRUCKLOAD_GMAIL_URL` to the
   deployment's HTTPS /exec URL and `TRUCKLOAD_GMAIL_SECRET` to the same shared secret.
   Set `TRUCKLOAD_MAIL_PROVIDER=gmail` to prevent fallback to Resend if configuration
   becomes incomplete. Do not copy secrets into GitHub.
6. Open Admin > Team access > Refresh delivery. The tracking notice should disappear
   if the sender is authorized. With owner consent, resend a welcome to an approved
   test staff email. Verify the message appears in Gmail Sent and Truckload's status
   becomes Sent. Confirm the staff can sign in.

## Delivery tracking limitations

Gmail acceptance is **Sent**, not Delivered. While the Team page is open it polls
for explicit machine-readable Gmail delivery-status notifications, matching both
the original RFC Message-ID and recipient. Positive DSNs can confirm delivery;
negative DSNs can set Bounced or Delivery delayed. Gmail does not ordinarily supply
positive delivery receipts to all external destinations. Unmatched, missing or
unparseable reports leave the message Sent; they never manufacture delivery.
The poll covers the most recent 50 active attempts, 30 days and 100 mailer-daemon
messages per query; the UI signals partial tracking if the mailbox search is
truncated. This is not a background webhook and updates when Team is refreshed.
Gmail quotas apply. Hard bounces should be investigated before resending.

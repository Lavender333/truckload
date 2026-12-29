# Truckload administrator email

Staff welcome emails and customer-copy support replies use a server-only Resend integration. No email secrets belong in GitHub or client code.

1. Verify an owned sending domain in Resend and create a send-only API key.
2. In Supabase project wxaghlxbiglxaqnbtjky > Edge Functions > Secrets, set RESEND_API_KEY to the new key, and TRUCKLOAD_EMAIL_FROM to a verified sender, for example `Truckload <support@your-verified-domain.com>`.
3. Sign in as owner and add an existing verified staff account. Saving the role automatically sends a branded welcome email with the admin link; no separate signup is required. A previously accepted welcome is not resent on a role edit. Failed or unsent welcomes can be retried from Team. Check its welcome status. An accepted API request is not proof of mailbox delivery; consult provider logs.
4. In Support, check Email a copy when replying. Replies remain saved in the app even if email fails; Compose email is the manual fallback. Only customer-visible reply text is sent, never internal notes.

No real staff grants or support emails are needed for automated tests. Test recipient, grant, and reply only with consent. The existing Web3Forms support forwarding remains unchanged.

## Staff-only invitations (no driver registration)
- For a new email, Save role creates an owner-authorized pending invitation, then uses Auth's invite delivery or the branded Resend integration if configured. The staff member is bound to the verified identity before the role is activated. A failed send remains pending, with Retry invitation. A revoked pending invitation cannot grant admin access.
- In Supabase Authentication > URL Configuration, allow the exact redirect `https://lavender333.github.io/truckload/dist/admin.html`. This ensures the invite verification link lands on the admin site instead of the driver sign-in page.
- In Authentication > Email Templates > Invite user, use the subject `Welcome to the Truckload team` and the HTML in `supabase/templates/staff-invite.html` for the native Auth welcome email. Do not change the sign-in OTP template.
- Auth's default sender has recipient and rate restrictions. Configure production custom SMTP (or a Send Email hook) in Authentication if not already configured. Resend for branded transactional messages is optional but configured with secure secrets as above. An accepted send is not evidence of delivery.
- No staff data is added to driver statistics or customer storage for staff-only identities. Existing driver accounts granted a role continue to be drivers.

## Delivery tracking and resends

The Team page displays provider acceptance, sent, delivered, delayed, bounced,
failed, suppressed and complained states, sent and delivered times, and the
last account sign-in timestamp. It refreshes while open and has a Refresh
delivery button. An owner can explicitly resend a welcome even after acceptance
or delivery, with a 60-second cooldown. Suppressed or complained addresses are
blocked. Each resend gets a distinct attempt ID, so late events for an older
message cannot alter the current status.

For real production delivery confirmation, in Resend > Webhooks create an endpoint:
`https://wxaghlxbiglxaqnbtjky.supabase.co/functions/v1/admin-email-webhook`.
Subscribe to `email.sent`, `email.delivered`, `email.delivery_delayed`,
`email.bounced`, `email.failed`, `email.complained` and `email.suppressed`.
Copy its signing secret directly into Supabase Edge Function Secrets as
`RESEND_WEBHOOK_SECRET`. Never share it in chat, GitHub or client code.
The endpoint verifies the provider signature and timestamp before writing
only the tagged attempt's status. Unrelated mail is ignored. A sending-only
Resend key is sufficient; no broad read permissions are required.

Native Supabase Auth invitations have acceptance status only; they do not
provide a Resend attempt ID or delivery webhook. The UI explicitly identifies
this limitation. Earlier messages without a tracking ID cannot be confirmed
retroactively; a new tracked resend can be confirmed when configured.

Verify end to end using Resend's documented test addresses in an isolated
provider test, then an owner-approved real recipient. No actual staff emails
are sent in automated tests.

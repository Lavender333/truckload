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

# Truckload administrator email

Staff welcome emails and customer-copy support replies use a server-only Resend integration. No email secrets belong in GitHub or client code.

1. Verify an owned sending domain in Resend and create a send-only API key.
2. In Supabase project wxaghlxbiglxaqnbtjky > Edge Functions > Secrets, set RESEND_API_KEY to the new key, and TRUCKLOAD_EMAIL_FROM to a verified sender, for example `Truckload <support@your-verified-domain.com>`.
3. Sign in as owner and add an existing verified staff account. Check its welcome status. An accepted API request is not proof of mailbox delivery; consult provider logs.
4. In Support, check Email a copy when replying. Replies remain saved in the app even if email fails; Compose email is the manual fallback. Only customer-visible reply text is sent, never internal notes.

No real staff grants or support emails are needed for automated tests. Test recipient, grant, and reply only with consent. The existing Web3Forms support forwarding remains unchanged.

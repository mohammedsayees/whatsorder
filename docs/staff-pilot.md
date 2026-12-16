# WhatsOrder Staff pilot

The pilot is for a UAE café, cafeteria or restaurant operating one location. AED 49 per month or AED 490 per year covers 25 current employees including those serving notice. Former employees retain history and release a seat. Manager logins and employee profiles are separate. Use a dedicated workspace. Cross-product conversion and multi-branch management are outside the pilot.

## Release and setup

1. Review and apply `supabase/migrations/20270117090000_staff_plan.sql` in an isolated environment first. Test its effect on the existing full product, listing, jobs and Staff tenants. Obtain approval before applying to production. Apply the migration before merging or deploying the app. Keep Staff provisioning closed until all services run the updated guards. If rolling back, pause Staff workspaces and disconnect their sessions before reverting the application.
2. Check the contact number configured by `NEXT_PUBLIC_DEMO_WHATSAPP_NUMBER`. The public `/staff` link opens a draft message. The visitor chooses whether to send it. No automated account creation or payment occurs.
3. In Super Admin open `/super-admin/restaurants/new?product=staff`. Confirm the owner email, business contact number and permission to invite. Creation starts the 336-hour trial immediately. Keep the workspace in onboarding. The restaurant stays private even when billing is active.
4. The owner signs in through `/admin-login`, adds employees under `/admin/staff`, sets the location and radius under Attendance, and prepares the roster. Share each activation link privately with its intended employee. The link binds to the first browser that activates it. Regenerate it after a lost device. Test access to pay details separately from manager tools.
5. To continue after the trial, confirm the customer's choice and any commercial requirements. Set the interval in Super Admin Billing before changing status to Active. Activation starts a fresh billing cycle. Issue the first invoice manually for that cycle and verify it. Subsequent cycles use the existing billing engine. At expiry the app blocks team and employee link access immediately. The billing job records suspension without issuing a trial invoice. Owner billing stays accessible.

## Optional operations alerts

Use the existing WhatsApp Web connector and server secrets. This unofficial connection carries disconnection and account restriction risks. Obtain permission before linking the number. In the owner’s WhatsApp screen scan the QR code, then select a restricted management group under Attendance → Late and no-show rules. Check membership before enabling alerts and after reconnecting. Individual alerts can name employees. Never share activation links, documents, salaries or exact GPS positions in a group.

Daily summaries default to off. Opt in to send yesterday’s UAE attendance counts through the existing morning cron. At most 20 eligible workspaces are selected per invocation. With three scheduled passes this limits capacity to at most 60 per day. A claim per workspace and date prevents duplicate attempts. Inspect staff_summary_deliveries for failed or stuck claims. A sent status means connector acceptance. Delivery to a device is unconfirmed. Verify the configured schedule, CRON_SECRET and hosting allowances before launch.

If disconnected, use the dashboard, employee portal and manual private link sharing. Connector-driven checks and WhatsApp deliveries can stop. Existing staff push requires device permission and configuration. No new paid service is provisioned. Monitor connector memory per session, database usage, storage, hosting and support time before adding customers.

## Staging acceptance

- Use two test tenants. Verify owner, manager and employee access, direct URLs, portal activation and revocation. Check a normal restaurant can still take orders and a Staff tenant has no storefront.
- Exercise day and night shifts, GPS permission denial, breaks, leave, tasks and payslips on a phone. Confirm seat 26 is rejected and a replacement can join after a departure.
- Use an authorised test number and private test group to check alerts, disconnect, reconnect and summary deduplication. Verify employee links still work during disconnection.
- Test expiry and manual activation for each interval. Verify billing dates and amounts. Confirm legal readiness to sell, privacy notices, employee data retention and deletion procedures before collecting payment or real staff records.

## Three-location pilot record

Use a separate workspace per location. Begin with one café and add the next two after the first completes a shift. Use synthetic employees while testing. Keep each restaurant’s existing attendance process running during the pilot.

| Check | Café A | Café B | Café C |
| --- | --- | --- | --- |
| Owner confirmed contact, price and trial end | Pending | Pending | Pending |
| Employee activated a private link and clocked in and out | Pending | Pending | Pending |
| Owner matched roster, breaks and paid hours to existing records | Pending | Pending | Pending |
| Manager access checked without salary visibility | Pending | Pending | Pending |
| Approved test group received one summary, if enabled | Pending | Pending | Pending |
| Staff completed a shift while WhatsApp was disconnected | Pending | Pending | Pending |
| Owner chose to continue or requested closure | Pending | Pending | Pending |

At the end of each week record support minutes, hosting cost, reconnects, failed alerts and attendance corrections per location. Compare the monthly cost estimate with AED 49. Stop expansion if an employee sees another café’s records, a payslip is incorrect or a disconnected connector prevents attendance. Keep identifiable employee details out of this sheet.

# Garage

Keep track of the car: WOF, rego, servicing and road user charges, fuel economy and what it all costs.

**[Try the live demo](https://codemastervy.github.io/garage/)**. Nothing to sign up for; anything you enter stays in your browser.

<p>
  <img src="docs/screenshots/laptop.png" alt="garage on a laptop" width="49%">
  <img src="docs/screenshots/laptop-2.png" alt="Another garage screen on a laptop" width="49%">
</p>
<p align="center"><img src="docs/screenshots/phone.png" alt="garage on a phone" width="280"></p>

- **Coming up:** every reminder by date, by odometer, or both ("in 151 days or in 1,900 km, around 19 Jan"), worked out from how far you usually drive. Overdue and due-soon (30 days or 1,000 km) stand out.
- **Set up for New Zealand:** WOF every 12 months (6 for cars first registered before 2000), rego, servicing every 10,000 km or a year, and a road user charges reminder for diesel and electric vehicles.
- **Done:** logs the job and cost and moves the reminder on: WOF and rego from their expiry date, a service from when it was done.
- **Fill-ups or charges:** economy in L/100 km (or kWh/100 km) from full tanks, counting part fills; cost per km; spending per month for the last year.
- **Calendar:** download all dated reminders as a calendar file with an alert a week before.
- Several vehicles, works on phones and laptops, light and dark mode. Everything is stored in your browser; back up and restore as a file.

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static files in dist/
```

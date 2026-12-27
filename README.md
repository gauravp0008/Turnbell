![Turnbell. A025 lets A026 go first, keeping the next place in line.](docs/turnbell.svg)

# Turnbell

A college print lab has one counter and a crowd of students. Someone needs two minutes to fix a document. In a paper queue, they either hold everyone up or lose their place.

With Turnbell, that student taps **Let one person go ahead**. Only the next two tickets trade places. Everyone else stays in order. The operator keeps working and the student sees the revised wait on their phone.

One laptop runs the desk, visitor page and public display over shared Wi-Fi. No phone numbers, cloud database, external QR service or internet connection are needed while it runs.

## Run on Vercel

The hosted site uses a private Vercel Blob store for one small queue. Link a **private** store to the project. Set a random production-only `TURNBELL_DESK_KEY` of at least 16 characters in the Vercel environment settings, then deploy. Keep this credential out of the repository, client code and URLs. To revoke all staff sessions, change the key and redeploy. Production and preview queues use separate paths in the linked store. Preview sign-in is disabled unless a separate key is configured there.

- **Visitors** open `/` or `/join`. The ticket is tied to the browser on that hostname. Use the same public hostname for everyone.
- **Staff** open `/desk` and enter the desk key. The staff cookie lasts up to 12 hours. Sign out in Desk settings. Use a separate browser for the public display.
- **Display** opens at `/display`. The QR code opens the HTTPS visitor link, including from other networks.
- Active pages refresh about every five seconds. Background tabs refresh when reopened. Conditional writes protect concurrent changes. Closed tickets are pruned on subsequent writes after seven days.
- Check Vercel Blob usage for this small installation. Reads and writes count against plan limits. This is for occasional use. For a busy or continuously running counter use a transactional database or run the LAN version.
- The Vercel build installs the Blob SDK. Local mode still works with Node alone. The notes below describe the original local server.

## Try it in a minute

Use **Node.js 24 or newer**. There are no packages to install. On Windows, double-click **start-windows.cmd** and choose **1**. From a terminal in this directory, run

```sh
npm run demo
```

1. Open [the desk](http://127.0.0.1:3000/desk). Sample ticket A024 is being served.
2. Choose **Visitor view → Get my ticket**. Your ticket is A031.
3. Switch to **Desk → Add walk-in → Add to queue** to put A032 behind you.
4. Return to **Visitor view → Let one person go ahead**. The waiting list now ends with A032, A031. A031 cannot move itself back again.
5. Use **Finish & call next** on the desk. Open **Display board** to see the change. To watch two screens together, open [the board](http://127.0.0.1:3000/display) in another tab.

The demo starts fresh on each server restart. For a standalone demo, run `npm run build:demo` and open `dist/Turnbell-Demo.html`. It works in one tab, resets on refresh and has no Wi-Fi sharing or database.

## Run a real queue

| Command | Who can connect | Storage |
| --- | --- | --- |
| `npm start` | This computer | SQLite |
| `npm run lan` | This computer and visitors on the network | SQLite |
| `npm run demo` | This computer, sample data | Memory |
| `npm test` | Local automated checks | Isolated temporary data |

1. Connect the laptop and visitors to the same **trusted** Wi-Fi. Start `npm run lan` or select option **3** in the Windows launcher.
2. At the laptop, open the printed **Staff desk** URL. Use the gear to name the desk and configure three services and baseline times. A service can be renamed once all its active tickets are closed.
3. Click **Show QR**. Print the poster or show it on the laptop. Visitors scan to join. For visitors without a smartphone, choose **Add walk-in** and give them the displayed ticket number.
4. Open the printed **Display** URL on a second screen. It shows the current number and up to four upcoming tickets. The visitor and display interfaces support English, Marathi and Hindi. Custom service names stay as entered.
5. Click **Call next** to start. **Pause entry** stops new arrivals while the desk keeps serving. **No-show** closes a missed turn and calls the next person. The three dots on the active ticket let you finish without calling the next visitor.
6. Stop the process with Ctrl+C. Restart it from the same directory to resume. The desk uses the laptop's local day for the daily totals. Ticket numbers continue across days.

### Network notes

The terminal prints the visitor URL. If the laptop has several network adapters, select its Wi-Fi IPv4 address explicitly. In PowerShell, for example, replace the sample address with one listed at startup.

```powershell
$env:TURNBELL_IP = "192.168.1.8"
npm run lan
```

Set `PORT` to change the default port of 3000. Restart and reprint the QR if the address or port changes. Guest Wi-Fi that isolates devices can prevent phones from reaching the laptop. Test the visitor URL on one phone before putting up the poster.

## How the estimates work

Each service starts with the desk's configured minutes. Once three jobs of that type have finished, Turnbell uses the median duration of up to 15 recent completed jobs. A missed turn never counts as a completed job.

For a waiting visitor, the estimate is the remaining time of the active job plus the expected durations of all waiting jobs ahead, rounded up to the next minute. For example, two minutes remaining plus a five-minute binding job gives a seven-minute estimate. An overdue active ticket contributes at least half a minute. The estimate assumes the operator calls the next ticket promptly.

**Avg. wait today** is a separate measurement. It averages the time from joining until being called for tickets completed today.

## Engineering notes

- **Queue rules** live in [public/queue.js](public/queue.js). Commands run against a copy. Two adjacent ranks can trade places without renumbering the printed tickets.
- **Concurrency** uses SQLite write transactions and a desk revision. Two staff tabs acting on the same revision cannot accidentally complete two people. A visitor retry returns their existing active ticket.
- **Live updates** use server-sent events. Each update carries a change signal. Clients fetch a fresh view appropriate to their role. A periodic refresh covers lost events.
- **Data boundaries** keep the staff view on the host loopback address. Network visitors receive public numbers and their own ticket through a random HttpOnly cookie. Only the server decides who can run a desk command.
- **Persistence** uses [src/store.js](src/store.js) and Node's built-in SQLite module. Closed tickets age out after seven days at startup or on the next change. Active tickets remain until closed. Runtime data is ignored by Git.
- **Tests** cover queue rules, the standalone demo, simultaneous requests, permission checks, event delivery, and SQLite restarts. The LAN test simulates the advertised network host over loopback. GitHub Actions runs the suite on Node 24.

See [the API and design notes](docs/design.md) for the state transitions and wire format.

## Limits

Turnbell is designed for **one trusted operator, one counter and one running server**. Wi-Fi mode uses plain HTTP and listens on all IPv4 interfaces. Anyone using the host laptop can control the desk. Keep it off the public internet and avoid tunnels or reverse proxies that make outside requests look local. Use a private network for non-sensitive queues.

A visitor must keep the same browser, cookies and host address to recover a ticket. A new browser can request a separate ticket. There is no identity verification, SMS or background push notification. Keep the page open and stay within Wi-Fi range. A maximum of 150 tickets may wait at once.

## Credits

The QR encoder and locally served fonts include their original license notices. See [third-party notices](THIRD_PARTY.md).

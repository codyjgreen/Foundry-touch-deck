# Security

## Reporting a vulnerability
Please use GitHub's **private vulnerability reporting** (*Security → Report a vulnerability*) rather than a public issue.

## How Foundry Touch Deck is protected
| Area | Protection |
|---|---|
| Deck sign-in | 6-digit random PIN, constant-time comparison. 5 wrong guesses lock that device out (doubling each time), and more than 50 wrong guesses from anywhere in 10 minutes pause all sign-ins. Sessions are HMAC-signed and expire after 30 days. Signing a screen out from Status revokes its session (kept in `revoked.json`, so it survives a restart). Every signed-in screen expires and is checked again on every command, so a screen left connected past 30 days (or signed out elsewhere) is cut off at once. Changing the PIN doesn't sign out screens that are already in; see Troubleshooting › Signing everyone out. Only the GM screen, claimed by typing the PIN again, can rename, re-profile or sign out other screens, or approve Foundry pairing, and the screen list never shows IP addresses. Screen profiles only choose which pages a screen shows: every signed-in screen can still edit the deck and run any action. |
| Network | The relay only answers private/LAN addresses (`lanOnly`) and only host names that belong to this machine (IP, `localhost`, `*.local`, `*.lan`, `*.home.arpa`, `*.internal`, `*.ts.net`, its hostname, or `allowedHosts`), which blocks DNS-rebinding attacks from web pages. The Foundry bridge is accepted only from the same computer. The relay's own log (on this computer only) records the address of refused connections (a bridge from another computer, a signed-out screen) so you can spot a stranger. The debug report you can copy from Status replaces addresses with [address]. Each screen is limited in how fast it can send commands and how many it can have waiting, and the image proxy only fetches image files from Foundry, a few at a time. |
| Pairing | Foundry can request the bridge secret, but only a PIN-signed-in deck can approve it, and the prompt shows the requesting page's real web address (browsers don't let pages fake it). Set `"pairing": false` in the config once paired to turn requests off entirely. |
| What the deck can do | A fixed list of actions (`module/scripts/actions.js`). No arbitrary code; custom logic runs as an existing Foundry macro. |
| Foundry HTML | Journal pages and biographies can be written by players, so they're cleaned with DOMPurify before display, and a strict Content-Security-Policy blocks inline and third-party scripts. |
| Health check | `/api/health` answers other devices with only "up" and whether Foundry is connected; world and GM names are shown to this computer only. |
| Image proxy | Fetches only from the connected Foundry origin and the Forge's asset CDN, re-checks every redirect, caps downloads at 20 MB and keeps its cache under 500 MB. |
| Secrets | The PIN and bridge secret live in `config.json` (readable only by your user account). In Foundry the bridge secret is a per-browser client setting, never a world setting, so players can't read it. |
| Releases | Built by GitHub Actions with pinned action versions; the step that runs npm has a read-only token, and releases include `SHA256SUMS.txt`. Dependabot proposes security updates weekly. |

## Things to know
- **Anyone with the PIN can control your game** through the deck's actions, including running any existing macro. Treat the PIN like a GM password, and change it in `config.json` if it leaks (delete `secret.json` to sign out every device).
- **Traffic on your network is not encrypted** (plain HTTP, like most LAN tools). Someone else on the same Wi-Fi could in principle capture the PIN or session. Use it on a network you trust; at a convention or hotel, use your phone's hotspot or a VPN such as Tailscale (its `*.ts.net` names are allowed).
- **Programs on the GM computer** can reach the relay on `127.0.0.1`. Only approve a pairing request if the address shown is your Foundry server, and keep the GM computer free of software you don't trust.

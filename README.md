# EthLens XR

**Follow Ethereum transfers from a wallet to a transaction, then inspect the same investigation in VR.** EthLens XR is a local investigation workspace for desktop browsers and Meta Quest Browser.

![EthLens desktop investigation with a directed graph and a selected USDT transaction](docs/screenshots/desktop-investigation.png)

*Screenshots show the local development build.*

## Run EthLens

Use [Node.js](https://nodejs.org/) 24 LTS or version 22.12 or later in the Node 22 line. Clone the repository and run the commands below from its root. The first run installs locked dependencies, then builds and serves the app.

```sh
git clone https://github.com/voloshka-eth/EthLens.git
cd EthLens
```

### Try it without an RPC key

```sh
npm run demo
```

Open [the sample investigation](http://127.0.0.1:5173/?fixture=25). Select a node, follow a connection or open **Transfer table**. The sample uses synthetic data and runs with the frontend alone.

### Investigate live Ethereum Mainnet data

1. Copy [`backend/.env.example`](backend/.env.example) to `backend/.env`.
2. Set `ETH_RPC_URL` to an [Alchemy](https://dashboard.alchemy.com/) Ethereum Mainnet HTTP endpoint. The app uses Alchemy for indexed wallet transfers. Keep your key in the local backend environment file.
3. Start both servers with one command.

```sh
npm start
```

Open [EthLens at localhost:5173](http://localhost:5173). Press **Ctrl+C** in the terminal to stop both servers. The frontend proxies API requests to NestJS at `127.0.0.1:80`. Both ports must be free. If your OS restricts port 80, use a terminal account that can bind to that port.

## Start an investigation

1. Paste an Ethereum address, transaction hash or supported explorer link into **Search**.
2. Select a connection to view the transaction, receipt, fee and token transfers. Select an address and use **Expand graph** to follow more hops. Use asset and direction filters or open **Transfer table** to inspect individual transfers.
3. Label addresses, group them into clusters and save a snapshot. Use **Export JSON** to move the graph, filters and annotations to another browser.

Each arrow points from sender to recipient. A path through the graph shows recorded connections. It does not by itself establish common ownership or that the same funds moved onward.

## Use it on Meta Quest 2

![EthLens XR scene preview with solid octahedron nodes, a floating transaction inspector and a control dock](docs/screenshots/xr-scene-preview.png)

*The running XR scene rendered from a simulated first-person viewpoint. This image was captured in a desktop browser.*

- **Wi-Fi:** Run EthLens over HTTPS on a trusted local network. Set `ETHLENS_HOST` to the PC's LAN IP, `ETHLENS_PORT` to an available port such as `8443`, and `ETHLENS_CERT` and `ETHLENS_KEY` to the TLS files. The certificate must be trusted by the headset and cover the IP or hostname it opens. Start with `npm start`, then open that HTTPS address in Meta Quest Browser and select **Enter XR**.
- **USB development:** Start EthLens, then run `adb reverse tcp:5173 tcp:5173`. Open `http://localhost:5173` in Meta Quest Browser and select **Enter XR**. See the [Quest setup and controller guide](frontend/README.md#quest-2) for setup details.
- **In XR:** Point and pull the trigger to select. Hold **Grip** to move a node, panel or the whole graph. Use the thumbstick to rotate or zoom, and **Center** to reset the view.

### Send a target from a phone or PC

In Quest, open **Companion → Generate code**. On a phone or PC, open the displayed Companion URL, enter the code and select **Send to XR** after pasting a target. Review it in the headset. Choose **Open investigation** to open a new view or **Add as node** to add an address to the current graph. Both devices must reach the same EthLens server.

![Companion confirmation after sending a public wallet address to Quest](docs/screenshots/companion-handoff.png)

[Read the Companion guide](frontend/README.md#companion)

## Under the hood

| Area | Implementation |
| --- | --- |
| Browser | TypeScript, Vite, Three.js and WebXR |
| Rendering | Instanced low-poly nodes, batched lines, adaptive graphics and optional motion |
| API | NestJS and Viem for the latest Mainnet block height, balances and receipts. Alchemy for indexed transfers. |
| Investigation | Bounded breadth-first graph expansion, filtered transfers, manual annotations and browser-local snapshots |
| Companion | Temporary pairing codes and a local relay for handing off targets and snapshots |

The [frontend guide](frontend/README.md) includes performance settings, profiling and development commands. Run `npm --prefix frontend test` to check the Companion relay.

**Feedback welcome.** If you try it, share which browser or headset you used and what you were trying to trace.

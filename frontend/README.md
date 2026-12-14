# EthLens XR

EthLens XR is a Vite, TypeScript, Three.js and WebXR frontend. It uses the approved burnt-maroon, solid-octahedron and Orbit design. Desktop and immersive views share one investigation.

## Run locally

Requires Node.js 20.19+ or 22.12+ and the EthLens NestJS server with the Graph module. The frontend defaults to `127.0.0.1:80`. Set `ETHLENS_API` if that address differs. The Investigation module enables multi-hop BFS. With a backend that only has the Graph module, **Expand graph** loads one hop for the selected address.

From this directory:

```sh
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). To serve the built app and Companion without the Vite development server:

```sh
npm run build
npm start
```

The built app's server uses `ETHLENS_HOST` and `ETHLENS_PORT` when provided. It proxies the six EthLens GET routes and serves the Companion relay. Static hosting alone requires equivalent routing for `/api` and `/relay`.

## Quest 2

With USB debugging enabled and Quest visible in `adb devices`, double-click `connect-quest.cmd` on Windows or run:

```sh
adb reverse tcp:5173 tcp:5173
```

In Meta Quest Browser open `http://localhost:5173`, then select **Enter XR**. The frontend proxies API traffic on the PC, so only port 5173 needs reversing. Use **Auto** or **Performance** initially. Start with **Motion off**. Changes to XR framebuffer scale apply when starting a session. Exit XR before testing a different scale.

Either controller points and selects. Grip moves the graph and two grips change its scale. Move either thumbstick left or right to rotate the graph, or up or down to zoom. **Center** resets its position, scale and orientation. Use **Search** for recent and bookmarked targets, **Paste** where permitted, or the hex keyboard. The browser-keyboard option returns to the normal browser view, where the system or a Bluetooth keyboard can enter the target. Reentering XR preserves the investigation. Search and Companion accept full hashes, addresses, Ethereum Mainnet Etherscan and Blockscout links, and EthLens deep links.

Point at an XR panel or a node and hold **Grip** to move that item. Edges follow a moved node. Point at empty space and hold **Grip** to move the whole graph. Two grips on empty space change the scale. Grip movement defaults to **2×** and can be set from **1×** to **3×** under **Settings → Controller movement**. **Reset node positions** restores the graph layout for the current investigation. On desktop, use right-button drag to move the graph. The **Transfer table** and its transaction details stay in XR. Use **Back** to return to the previous panel or investigation selection. The dock clock uses the browser's local time.

- Use **Add node** to insert an address from the clipboard, recent addresses, the hex keyboard or a paired Companion. Adding an address creates an isolated node. Expand it to load its actual transfers.
- Select a node and choose **Remove node** to remove it and its connected transfers from the investigation. **Back** restores them.
- Hold a node with **Grip** and move either thumbstick to rotate it. The root's ring follows its rotation. Use **Turn ←** or **Turn →** to rotate the entire graph, or move either thumbstick sideways without Grip. **Reset node positions** resets individual node rotations.
- Select an address and open **Label / cluster**. The editor displays the full target address, current label and cluster. Set the same cluster name for multiple addresses to group them. The inspector and graph labels show the cluster, and **Focus cluster** isolates its members in the graph.
- To reposition an XR menu with the trigger, point at **Move** in its top-right corner and press the trigger. Aim at the new location and press the trigger again to drop it. With **Move** active or while holding the panel with **Grip**, use either thumbstick sideways to turn the panel or up/down to tilt it. **Settings → Reset panel layout** restores the starting positions and angles.

Address links use `/?address=0x…`. Transaction links use `/?tx=0x…`. Click an edge for transaction details or a node for address tools. For grouped connections the inspector exposes the individual transfers. Filter and rendering budgets affect what is drawn. Snapshot export includes the loaded graph.

## Companion

Select **Companion → Generate code** in XR. On a PC or phone, open **Companion → Enter pairing code**, or open the full Companion URL shown in XR. Both devices must use the same running EthLens server. Enter the eight-digit code and select **Connect**. Choose a recent target or paste an explorer link, then select **Send to XR**. On desktop, **Send via Companion** in the transaction inspector opens the pairing page with the hash already filled in. The recipient confirms or dismisses the target. **Back** restores the prior investigation.

The relay uses same-origin JSON POST requests and roughly 1.6-second polling. It keeps short-lived pairing codes, independent sender/receiver tokens and one pending target per session in server memory. Codes expire after two minutes, paired sessions after 15 minutes. A receiver can disconnect the session. Pairing is rate-limited per peer address. Keep the relay private to the development LAN.

If clipboard access is blocked inside XR, choose **Send to Companion** and then **Receive from XR** on the paired device. The device can copy a hash or download a graph snapshot. For a snapshot larger than 256 KiB, use **Download in browser** from the XR export panel. The portable JSON contains the investigation graph and its current options.

A phone cannot reach the PC through the Quest's ADB reverse loopback address. Keep the Quest on its reverse connection and serve the phone over the PC's LAN IP with a trusted TLS certificate, for example by setting `ETHLENS_HOST=0.0.0.0`, `ETHLENS_CERT` and `ETHLENS_KEY` for `npm start`. The certificate must identify the name or address the phone opens, and the OS firewall must allow the port. Both devices must reach the same server process. The relay never receives custom RPC credentials.

## Connection settings and snapshots

**Backend RPC** uses the NestJS configuration. **Custom Mainnet RPC** is direct browser JSON-RPC for block information, balances and transaction inspection. The endpoint must support browser CORS and Ethereum Mainnet. Alchemy-indexed transfers, wallet history and BFS continue to use NestJS. Custom URLs stay in tab storage and are excluded from JSON exports and Companion traffic.

Snapshots are saved in IndexedDB by browser origin. Export/import JSON to move between origins or devices. Cursors are excluded from portable exports. Reopen an address or expand a node to request fresh pages. The snapshots remain independent on the PC and Quest until transferred. Export any important snapshot before clearing browser data.

## Profiling

The **Settings** panel has four synthetic fixtures (25/50, 100/200, 300/600 and 600/1,200 nodes/edges). Load one, choose the graphics preset and motion setting, and start **Measure 12 seconds** in desktop or immersive mode. **Export metrics** saves results including mode, browser user agent, visible connections, draw calls, triangles, active GPU resource counts, layout time, FPS and frame interval percentiles. **Quality** exposes the full fixture at default user budgets, subject to aggregation and visible endpoints. Quest Auto may simplify earlier.

- Frame interval includes presentation cadence and scheduling. CPU submit time measures app work and Three.js submission. The app does not expose a GPU time estimate.
- On the physical Quest 2, enable the OVR Metrics Tool Performance HUD, choose the headset in Meta Quest Developer Hub, and collect CPU/GPU timing and stale frames. Run each fixture on Auto and Performance, motion off and on. Include a sustained run with multiple expansions, resets and XR exits/reentries to observe thermal behavior and check the resource counts.
- Repeat the run while selecting nodes, opening transactions and using the spatial controls. If performance falls under the headset refresh target, first lower graph/label budgets, then reenter XR with a lower framebuffer scale.
- [Meta WebXR profiling workflow](https://developers.meta.com/vr/documentation/web/webxr-perf-workflow/)

`npm test` exercises the Companion relay. `npm run build` type-checks and bundles the app.

# EthLens XR

EthLens XR is a local Ethereum Mainnet investigation workspace for desktop browsers and Meta Quest Browser. Search for a wallet, transaction hash or explorer link, then explore directed ETH and ERC-20 transfers in a 3D graph. The Companion page lets you send a target from a phone or PC to the headset for confirmation.

## Quick start

Use Node.js 22.12+ or 24 and open two terminals in this repository.

**Backend**

In `backend/.env`, set `ETH_RPC_URL` to an Ethereum Mainnet Alchemy endpoint and set `PORT=80`.

```sh
cd backend
npm ci
npm run start
```

**Frontend**

```sh
cd frontend
npm ci
npm run dev
```

Open [EthLens at localhost:5173](http://localhost:5173). To see the renderer with sample data, open the [synthetic graph](http://localhost:5173/?fixture=25).

The frontend proxies API calls to the local NestJS server. If it runs on another address, set `ETHLENS_API` in the frontend process. **Expand graph** uses multi-hop search when the backend exposes the Investigation API. With the Graph module alone, it expands one hop from the selected address.

## Meta Quest 2

Open EthLens in Meta Quest Browser and select **Enter XR**. Use HTTPS on a trusted local network for Wi-Fi access, or USB with `adb reverse` for local development. The [frontend guide](frontend/README.md#quest-2) covers both workflows, controller input, Companion, snapshots and performance settings.

## Checks

From `frontend`, run `npm test` and `npm run build`. The built app can be served with `npm start` from the same directory.

# Ryan's Life

A fast, zero-backend, offline-first personal Kanban board built as an iPhone-friendly PWA.

## Features
- **Custom columns**: Starts with `Backlog`, `To Do`, `In Progress`, `Done` — add, rename, reorder, or delete columns anytime.
- **Priority + manual ranking**: Tasks auto-sort by priority (`Urgent` → `High` → `Medium` → `Low`) and keep your exact manual rank within each priority tier.
- **Optional due dates**: Add a due date with one-tap `Today`, `Tomorrow`, and `Next Week` presets, with color-coded overdue / today badges.
- **Done celebration**: Moving any task into `Done` triggers a quick confetti burst.
- **iPhone-first UX**: Swipe between columns, tap column tabs, drag cards by their grip handle, or use one-tap status/priority/rank controls in the slide-up sheet.
- **100% local & offline**: Data lives on your device (`localStorage`) with offline Service Worker caching and JSON export/import backup.

---

## 1. Run Locally & Preview on Your iPhone (Same Wi-Fi)

From this directory:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

- On your **Mac**: open `http://localhost:8000`
- On your **iPhone** (connected to the same Wi-Fi): find your Mac's local IP (`ipconfig getifaddr en0`) and open `http://<YOUR_MAC_IP>:8000` in Safari.

---

## 2. Deploy Free Forever (Zero Cloud Compute)

Because Ryan's Life is 100% static files with no build step:

- **GitHub Pages (free):**
  1. Push this folder to a GitHub repository.
  2. In the repo, go to **Settings → Pages → Source: Deploy from a branch (`main` / `/ (root)`)**.
  3. Open your `https://<username>.github.io/<repo>/` URL on your iPhone.
- **Netlify Drop / Vercel (free):**
  1. Drag-and-drop this folder onto https://app.netlify.com/drop (or connect your Git repo in Vercel).
  2. No build command needed.

---

## 3. Install to Your iPhone Home Screen

1. Open your hosted HTTPS URL in **Safari** on your iPhone.
2. Tap the **Share** button (square with up arrow).
3. Tap **Add to Home Screen** → **Add**.
4. Launch **Ryan's Life** from your Home Screen — it runs full-screen and works offline!

---

## 4. Run Automated Tests (Built-In macOS JavaScriptCore)

```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/store.test.js
```

# The Pi on the TV

A Raspberry Pi wired to the TV, always on, showing the game server's table
page full-screen. It runs no server; it only needs the internet. Switch the TV
to its input and the lobby is there.

Full walk-through with reasons: "Family game server — setup and design"
(Claude doc), <https://claude.ai/artifact/2XNM3zdRExXnvvZ9NktmJK>. Nothing here
has been run on a real Pi yet; correct it as you go.

## Once

1. **Flash** Raspberry Pi OS (64-bit, desktop) with Raspberry Pi Imager:
   hostname `gamepi`, user `games`, Wi-Fi, SSH on.
2. **Update:** `sudo apt update && sudo apt -y full-upgrade`
3. **`sudo raspi-config`:** auto login to the desktop as `games`; screen
   blanking off.
4. **The screen key** (the same value as the server's `SCREEN_KEY` secret):

   ```sh
   mkdir -p ~/.config/ffg && chmod 700 ~/.config/ffg
   read -r KEY && printf %s "$KEY" > ~/.config/ffg/screen-key && chmod 600 ~/.config/ffg/screen-key
   ```

5. **The kiosk script:** copy `pi/kiosk.sh` to `~/kiosk.sh`, then
   `chmod +x ~/kiosk.sh`.
6. **Start it with the desktop:** put one line, `~/kiosk.sh &`, in
   `~/.config/labwc/autostart`.
7. **Reboot.** The TV should land on the lobby with a QR code.
8. **Once it all works,** `sudo raspi-config` → Performance Options → Overlay
   File System → on. The card becomes read-only, which protects it from power
   cuts. Turn it off again before changing anything (including pairing
   Bluetooth controllers, which are remembered on the card).

## Checks

- [ ] Boots to the lobby with nobody touching it, after a reboot and after pulling the power
- [ ] The picture is still there after 20 minutes idle
- [ ] A phone scanning the QR code joins the room shown

## Testing at home before the server is deployed

Run the server on a laptop (`cd server && npm start`) and point the Pi at it:
`SITE=http://<laptop address>:3000 ~/kiosk.sh`. With no `SCREEN_KEY` set on the
laptop, any screen may open a room.

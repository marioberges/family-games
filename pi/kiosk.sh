#!/bin/sh
# Keep a full-screen browser on the game server's table page. Started by the
# Pi's desktop at login (see pi/README.md); it reopens the browser if it ever
# closes.
#
# The screen key is NOT in this file or in the repository. It lives in
# ~/.config/ffg/screen-key on the Pi, readable only by its owner.

SITE="${SITE:-https://play.funfamily.games}"
KEY_FILE="$HOME/.config/ffg/screen-key"

# Wait for the network and the server.
until curl -sf "$SITE/health" >/dev/null; do sleep 3; done

KEY=""
[ -r "$KEY_FILE" ] && KEY=$(cat "$KEY_FILE")

while true; do
  # The key travels in the #fragment, which browsers never send to the
  # server; the page stores it and wipes it from the address.
  chromium "$SITE/screen#key=$KEY&kiosk" \
    --kiosk --noerrdialogs --disable-infobars --no-first-run \
    --start-maximized --check-for-update-interval=31536000 \
    --autoplay-policy=no-user-gesture-required
  sleep 2
done

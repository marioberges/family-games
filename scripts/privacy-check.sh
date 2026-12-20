#!/usr/bin/env bash
# privacy-check: list anything personal about to go into this public repository.
#
#   ./scripts/privacy-check.sh          before a commit: the staged changes
#   ./scripts/privacy-check.sh A..B     before a push or a merge: the commits in A..B
#                                       (e.g. origin/main..HEAD, or @{u}..HEAD)
#   ./scripts/privacy-check.sh FILE     a PR description or any other text file
#
# It prints candidates; a person reads each one and decides. Exit status 1 if
# anything was printed. See "Nothing personal in the repo" in CLAUDE.md.
#
# Names and places that must never appear (family names, schools, the town)
# can't be listed here, because this file is public. Put them, one extended
# regular expression per line, in a file outside the tree:
#   ~/.config/family-games/private-words   (or set FAMILY_PRIVATE_WORDS)
set -u
words="${FAMILY_PRIVATE_WORDS:-$HOME/.config/family-games/private-words}"
arg="${1:-}"
if [ -z "$arg" ]; then
  added=$(git diff --cached -U0 | grep -E '^\+[^+]')
  meta="$(git config user.name) <$(git config user.email)>"
  files=$(git diff --cached --name-only --diff-filter=AM)
elif [ -f "$arg" ]; then
  added=$(sed 's/^/+/' "$arg"); meta=""; files=""
else
  added=$(git log -p -U0 --format= "$arg" | grep -E '^\+[^+]')
  meta=$(git log --format='%an <%ae>%n%cn <%ce>%n%B' "$arg")
  files=$(git log --format= --name-only --diff-filter=AM "$arg" | sort -u)
fi

pat='[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}'                     # emails
pat+='|\(?\b[0-9]{3}\)?[-. ][0-9]{3}[-. ][0-9]{4}\b'                      # phone numbers
pat+='|\b([0-9]{1,2}|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen)[- ](year|yr)s?[- ]old'
pat+='|\b(daughter|son|sons|wife|husband|our kids?|my kids?|the kids)\b'
pat+='|\b(school|grade [0-9]|birthday|gifts?|our house|home address|street|avenue|zip code)\b'
pat+='|\b(wi-?fi (name|password)|ssid|192\.168\.[0-9.]+|10\.[0-9]+\.[0-9]+\.[0-9]+)\b'
if [ -s "$words" ]; then
  pat+="|$(grep -v -E '^\s*(#|$)' "$words" | paste -sd'|')"
else
  echo "(no private words file at $words: family names and places are not being checked)" >&2
fi
times='\b([01]?[0-9]|2[0-3]):[0-5][0-9]\b'                                 # clock times
ok='noreply@|git@github\.com|@[0-9]+x\.(png|jpe?g|webp)|marioberges(\.github\.io|/[A-Za-z0-9._-]+)'

found=0
show() { [ -n "$2" ] && { echo "== $1"; echo "$2"; found=1; }; }
scrub() { sed -E "s#[A-Za-z0-9._%+-]*($ok)[A-Za-z0-9./_-]*##gI"; }
show "added lines" "$(printf '%s\n' "$added" | scrub | grep -i -E "$pat" | cut -c1-200 | sort -u | head -60)"
show "clock times (a real person's schedule?)" "$(printf '%s\n' "$added" | grep -E "$times" | cut -c1-200 | sort -u | head -30)"
show "authors, committers, messages" "$(printf '%s\n' "$meta" | scrub | grep -i -E "$pat|$times" | sort -u)"
show "new binary or media files" "$(printf '%s\n' "$files" | grep -i -E '\.(jpe?g|png|heic|gif|webp|wav|m4a|mp3|aac|caf|mov|mp4|pdf|zip)$' | grep -v -E '/icons/|^games/oath/portraits/')"
show "embedded media" "$(printf '%s\n' "$added" | grep -o -E 'data:(image|audio|video)/[a-z0-9.+-]+;base64,.{0,20}' | sort -u)"
exit $found

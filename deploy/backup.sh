#!/bin/sh
# Daily backup of the relay's data (records, files, relay key, reviewers.json, blocklist). Keeps the 14 newest.
# Install:  mkdir -p ~/backups && crontab -e   then add:   17 3 * * * sh /home/chronicle/chronicle/deploy/backup.sh
# Then COPY the backups OFF this server (see docs/RELAY-VPS.md): a backup on the same disk is not a backup.
set -eu
DEST="${BACKUP_DIR:-$HOME/backups}"; mkdir -p "$DEST"
FILE="$DEST/relay-$(date +%F).tar.gz"
docker run --rm -v chronicle_relay-data:/data:ro -v "$DEST":/backup alpine tar -czf "/backup/$(basename "$FILE")" -C /data .
ls -1t "$DEST"/relay-*.tar.gz | tail -n +15 | xargs -r rm -f
echo "backup written: $FILE ($(du -h "$FILE" | cut -f1))"

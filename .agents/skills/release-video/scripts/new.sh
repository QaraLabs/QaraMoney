#!/bin/sh
# Starts a video directory from the template: kit.js, logo.svg and a story.html to rewrite.
#   scripts/new.sh <video-dir> [staging-dir]
# With a staging dir, its story.html replaces the template's.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
dir=${1:?usage: new.sh <video-dir> [staging-dir]}
mkdir -p "$dir/beats"
cp "$here/template/kit.js" "$here/template/logo.svg" "$dir/"
if [ -n "${2:-}" ] && [ -f "$2/story.html" ]; then cp "$2/story.html" "$dir/story.html"
elif [ ! -f "$dir/story.html" ]; then cp "$here/template/story.html" "$dir/story.html"; fi
echo "$dir"

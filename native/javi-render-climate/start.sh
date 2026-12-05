#!/bin/sh

official=/var/opt/mgu-render/current/mgu-render
candidate=/var/opt/javi-render-climate/current/mgu-render
fingerprint=$(sha256sum "$official" 2>/dev/null)

# Only substitute the exact official 0.6.32 build. A Store update takes
# precedence. Using exec preserves the socket activation PID and descriptors.
if [ "${fingerprint%% *}" = c5d444c5627c3a36a3548b32fa055b6f7feb6a84e1d6f3ea3138d837d1480b93 ] && [ -x "$candidate" ]; then
    exec "$candidate" "$@"
fi

printf '%s\n' 'BMWLauncher: se usa Renderer de serie; variante de climatización no aplicable' >&2
exec "$official" "$@"

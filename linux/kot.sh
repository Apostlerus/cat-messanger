#!/bin/sh
# Запуск Kot в Linux: /usr/bin/kot из пакета .deb (собирает его scripts/deb.js).
#
# Пакет кладёт Kot в /usr/lib/kot. Писать туда может только администратор, и обновить себя по сети Kot оттуда
# не смог бы. Поэтому работает он из домашней папки: при первом запуске и после установки нового пакета туда
# его переносит place.js. Дальше Kot обновляется сам, без пароля.
#
# К этому же файлу привязан профиль AppArmor (/etc/apparmor.d/kot): без него свежая Ubuntu не даёт Chromium
# построить песочницу. Действует он на всё, что отсюда запущено.
seed=/usr/lib/kot
case "$XDG_DATA_HOME" in
  /*) home=$XDG_DATA_HOME/kot ;;
  *) home=$HOME/.local/share/kot ;;
esac

if ! cmp -s "$seed/package-version" "$home/package-version"; then
  ELECTRON_RUN_AS_NODE=1 "$seed/Kot" "$seed/place.js" "$seed" "$home"
fi

# Перенести не вышло, например кончилось место: работает и отсюда, но обновляется тогда только новым пакетом
[ -x "$home/Kot" ] || home=$seed
unset ELECTRON_RUN_AS_NODE
exec "$home/Kot" "$@"

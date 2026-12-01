#!/usr/bin/env python3
"""Подключает библиотеку движка Background Runner к Android-проекту.

Capacitor каждый раз создаёт папку app/android заново (`npx cap add android`), поэтому правку,
которую требует документация плагина, делаем при сборке. В файл app/build.gradle в блок
repositories → flatDir добавляется папка с android-js-engine-release.aar из node_modules.

Использование: python3 app/patch-background-runner.py app/android/app/build.gradle
"""
import re
import sys

LINE = "dirs '../../node_modules/@capacitor/background-runner/android/src/main/libs', 'libs'"

path = sys.argv[1]
text = open(path, encoding='utf-8').read()

if 'background-runner/android/src/main/libs' in text:
    print('Уже подключено, ничего не меняю')
    sys.exit(0)

# repositories { flatDir { dirs '...', 'libs' } }
pattern = re.compile(r"(flatDir\s*\{\s*)(dirs\s+[^\n]*)", re.S)
match = pattern.search(text)
if not match:
    print('::error::В build.gradle не найден блок flatDir, нужно подключить Background Runner вручную (см. README плагина)')
    sys.exit(1)

text = text[:match.end()] + "\n        " + LINE + text[match.end():]
open(path, 'w', encoding='utf-8').write(text)
print('flatDir для Background Runner добавлен')

"""Extração automática antiga desativada. Use collector.encartes.bot_fila."""

import sys


def main() -> int:
    print("Leitura pelo Gemma desativada. A fila deve ser lida por um bot com python -m collector.encartes.bot_fila.", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())

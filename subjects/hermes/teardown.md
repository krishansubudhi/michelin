Hermes may leave a background gateway process (it exits by itself when idle). Stop it and delete the run's files, with TMP from setup's notes (or the scratch folder named at the end of this prompt if setup printed nothing):

```bash
TMP=<TMP from setup>
P=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['pid'])" "$TMP/home/gateway.pid" 2>/dev/null) && kill "$P" 2>/dev/null
rm -rf "$TMP/work" "$TMP/home" && echo "teardown ok"
```

The runner deletes TMP itself after teardown.

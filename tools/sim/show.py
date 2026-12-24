import json,sys
rows=sorted([json.loads(l) for l in open(sys.argv[1])],key=lambda r:r['id']); ks=[k for k in rows[0] if k!='id']
print('id '+' '.join(f'{k:>13}' for k in ks))
for r in rows: print(f"{r['id']:>2} "+' '.join(f'{str(r[k]):>13}' for k in ks))
for k in ks:
  v=[r[k] for r in rows]; print(f"{k:>13}: wins {sum(1 for x in v if isinstance(x,int))}/20")

import {drill, Drill, Id} from './brahmastras';

type Solution={cpp:string;python:string;format:string};
const row='The first line contains the seven values.';
const solutions:Record<Id,Solution>={
  window:{
    format:row+' The second is the window size.',
    cpp:`    int k;
    cin >> k;
    int sum = 0, best = 0;
    for (int i = 0; i < n; i++) {
        sum += a[i];
        if (i >= k) sum -= a[i - k];
        if (i >= k - 1) best = max(best, sum);
    }
    cout << best;`,
    python:`k = int(input())
total = sum(a[:k])
best = total
for i in range(k, len(a)):
    total += a[i] - a[i-k]
    best = max(best, total)
print(best)`
  },
  pairs:{
    format:'The first line contains seven sorted, distinct values. The second is the target sum.',
    cpp:`    int target;
    cin >> target;
    int l = 0, r = n - 1, pairs = 0;
    while (l < r) {
        int sum = a[l] + a[r];
        if (sum < target) l++;
        else if (sum > target) r--;
        else {
            pairs++;
            l++;
            r--;
        }
    }
    cout << pairs;`,
    python:`target = int(input())
l, r = 0, len(a)-1
pairs = 0
while l < r:
    total = a[l] + a[r]
    if total < target:
        l += 1
    elif total > target:
        r -= 1
    else:
        pairs += 1
        l += 1
        r -= 1
print(pairs)`
  },
  search:{
    format:'The first line contains seven sorted values. The second is the minimum required size. At least one room fits.',
    cpp:`    int target;
    cin >> target;
    int l = 0, r = n;
    while (l < r) {
        int mid = (l + r) / 2;
        if (a[mid] >= target) r = mid;
        else l = mid + 1;
    }
    cout << l + 1;`,
    python:`target = int(input())
l, r = 0, len(a)
while l < r:
    mid = (l + r) // 2
    if a[mid] >= target:
        r = mid
    else:
        l = mid + 1
print(l + 1)`
  },
  prefix:{
    format:row+' The second contains the two day numbers, counting from 1.',
    cpp:`    int l, r;
    cin >> l >> r;
    int prefix[n + 1] = {};
    for (int i = 0; i < n; i++)
        prefix[i + 1] = prefix[i] + a[i];
    cout << prefix[r] - prefix[l - 1];`,
    python:`l, r = map(int, input().split())
prefix = [0]
for value in a:
    prefix.append(prefix[-1] + value)
print(prefix[r] - prefix[l-1])`
  },
  dp:{
    format:'Enter the seven daily rewards on one line.',
    cpp:`    int earlier = 0, best = 0;
    for (int reward : a) {
        int take = earlier + reward;
        earlier = best;
        best = max(best, take);
    }
    cout << best;`,
    python:`earlier = best = 0
for reward in a:
    earlier, best = best, max(best, earlier + reward)
print(best)`
  },
  graph:{
    format:'Stations A to G are numbered 0 to 6. The first line counts connections. Each remaining line connects two stations in both directions.',
    cpp:`    int m;
    cin >> m;
    vector<vector<int>> adj(7);
    for (int i = 0; i < m; i++) {
        int a, b;
        cin >> a >> b;
        adj[a].push_back(b);
        adj[b].push_back(a);
    }
    vector<int> dist(7, -1);
    dist[0] = 0;
    queue<int> q;
    q.push(0);
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        for (int v : adj[u]) {
            if (dist[v] != -1) continue;
            dist[v] = dist[u] + 1;
            q.push(v);
        }
    }
    cout << dist[6];`,
    python:`from collections import deque
adj = [[] for _ in range(7)]
for _ in range(int(input())):
    a, b = map(int, input().split())
    adj[a].append(b)
    adj[b].append(a)
dist = [-1] * 7
dist[0] = 0
q = deque([0])
while q:
    u = q.popleft()
    for v in adj[u]:
        if dist[v] == -1:
            dist[v] = dist[u] + 1
            q.append(v)
print(dist[6])`
  }
};

function stdin(d:Drill){
  if(d.edges)return [d.edges.length,...d.edges.map(edge=>edge.join(' '))].join('\n');
  const parameter=d.range?.map(n=>n+1).join(' ')||d.target;
  return d.cells.join(' ')+(parameter?'\n'+parameter:'');
}

// Only fixed source templates can be loaded by the playground. Links carry no code.
export function example(d:Drill,language:'cpp'|'python'){
  const solution=solutions[d.id];
  const input=d.edges?'':'    const int n = 7;\n    int a[n];\n    for (int &x : a) cin >> x;\n';
  const code=language==='python'
    ? (d.edges?'':'a = list(map(int, input().split()))\n')+solution.python+'\n'
    : '#include <iostream>\n#include <algorithm>\n#include <vector>\n#include <queue>\nusing namespace std;\n\nint main() {\n'+input+solution.cpp+'\n}\n';
  const cases=[d,drill(d.id,((d.seed+701)>>>0)||1),drill(d.id,((d.seed+51871)>>>0)||1)]
    .map(item=>({input:stdin(item),expectedOutput:String(item.answer)}));
  return {language,code,cases,format:solution.format};
}

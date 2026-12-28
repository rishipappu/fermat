/* A sample assignment in the style of an undergraduate combinatorics course. Written for the Lab. */
const v = (v, min, max, step = 1) => ({ v, min, max, step });
const ex = (latex, color, opt) => ({ latex, color, ...(opt && { opt }) });
const HOMEWORK = {
  title: 'Homework 3',
  sub: 'Counting, graphs and generating functions',
  note: 'Justify every answer, even where the question does not ask you to.',
  problems: [
    {
      id: 1,
      name: 'Cutting corners',
      points: 15,
      text: `A solid with flat faces and no holes has $V$ vertices, $E$ edges and $F$ faces, and $V - E + F = 2$.

(a) One corner, where $d$ edges meet, is sliced off by a flat cut that reaches no other corner. Find the new numbers of vertices, edges and faces.

(b) Show that $V - E + F$ is still $2$.

(c) All corners of a cube are sliced off this way. How many vertices, edges and faces are there now?`,
      models: [
        {
          name: 'Sliced solid',
          view: '3d',
          vars: {
            s: { v: 'cube', options: Object.keys(SOLIDS), label: 'solid' },
            c: { ...v(1, 0, 20), label: 'corners cut' },
            t: { ...v(0.3, 0.05, 0.45, 0.01), label: 'depth of cut' },
          },
          layers: [{ type: 'solid', name: '$s', cut: 'c', depth: 't' }],
          readout: ['V = {V}', 'E = {E}', 'F = {F}', 'V − E + F = {V-E+F}'],
        },
        {
          name: 'Flattened cube',
          view: '2d',
          hint: 'The cube with one corner cut, pressed flat. Drag a vertex to move it',
          vars: { k: { ...v(3, 1, 6), label: 'colors' } },
          layers: [
            {
              type: 'graph',
              n: 10,
              k: 'k',
              edges: [
                [0, 1],
                [1, 2],
                [2, 3],
                [3, 0],
                [4, 5],
                [4, 6],
                [0, 4],
                [1, 5],
                [3, 6],
                [5, 7],
                [6, 8],
                [2, 9],
                [7, 8],
                [8, 9],
                [7, 9],
              ],
              pos: [
                [-1.25, -1],
                [1.25, -1],
                [1.25, 1],
                [-1.25, 1],
                [-0.65, -0.5],
                [0.6, -0.5],
                [-0.65, 0.5],
                [0.6, 0],
                [0.12, 0.5],
                [0.72, 0.56],
              ],
            },
          ],
          readout: ['V = {V}', 'E = {E}', 'Edges that clash: {D}'],
        },
      ],
      plan: [
        'Draw the corner before and after the cut, and label the $d$ edges that meet there.',
        'Count what disappears: one vertex.',
        'Count what is new: vertices, edges and faces.',
        'Put the new counts into $V - E + F$ and compare.',
      ],
      proof: `**Claim.** Slicing off one corner keeps $V - E + F = 2$.

**Proof.** Let $d$ edges meet at the corner we slice off. The cut meets each of those $d$ edges once.

The old corner is gone, and each cut edge has a new endpoint, so $V' = V - 1 + d$.

The cut is a polygon with $d$ sides. Those sides are new edges, and the old edges only get shorter, so $E' = E + d$.

The polygon itself is one new face, so $F' = F + 1$.

Then $$V' - E' + F' = (V - 1 + d) - (E + d) + (F + 1) = V - E + F = 2.$$`,
    },
    {
      id: 2,
      name: 'Domino tilings',
      points: 20,
      text: `Let $T(n)$ be the number of ways to cover a $2 \\times n$ board with dominoes, with $T(0) = 1$.

(a) Show that $T(n) = T(n-1) + T(n-2)$ for all $n \\ge 2$.

(b) Show that $T(n) < 2^n$ for all $n \\ge 1$.`,
      models: [
        {
          name: 'All tilings',
          view: '2d',
          vars: { n: v(6, 1, 10) },
          layers: [{ type: 'tilings', n: 'n' }],
          readout: ['T({n}) = {fib(n+1)}'],
        },
        {
          name: 'Growth',
          view: '2d',
          vars: { N: { ...v(8, 2, 20), label: 'columns, up to' }, b: { ...v(2, 1.2, 2.5, 0.01), label: 'base' } },
          range: { x: [-0.8, 'N+0.8'] },
          exprs: [ex('T_n=\\operatorname{fib}(n+1)', 0, { to: 'N', as: 'bars' }), ex('y=b^x', 1)],
          readout: ['T({N}) = {fib(N+1)}', '{b}^{N} = {b^N}'],
        },
      ],
      plan: [
        'Work out $T(1)$ to $T(4)$ by drawing.',
        'Sort the tilings by how the last column is covered.',
        'Match each group with a smaller board.',
        'For part (b), decide how many base cases the induction needs.',
      ],
      proof: `**Claim.** $T(n) < 2^n$ for all $n \\ge 1$.

**Proof.** We use strong induction on $n$.

For $n = 1$ there is one tiling, so $T(1) = 1 < 2$.

Now let $n \\ge 2$ and suppose the claim holds for all smaller values. By part (a),
$$T(n) = T(n-1) + T(n-2) < 2^{n-1} + 2^{n-2} < 2^n.$$

So the claim holds for all $n \\ge 1$.`,
      check: [
        ['ok', 'For $n = 1$ there is one tiling, so $T(1) = 1 < 2$.', 'The base case is right.'],
        [
          'gap',
          'suppose the claim holds for all smaller values',
          'For $n = 2$ you use the claim at $n - 2 = 0$. But $T(0) = 1$ is not less than $2^0 = 1$. Treat $n = 2$ separately, or use $T(0) \\le 2^0$.',
        ],
        ['ok', '2^{n-1} + 2^{n-2} < 2^n', 'This is $\\tfrac{3}{4} \\cdot 2^n < 2^n$.'],
      ],
    },
    {
      id: 3,
      name: 'Coloring a cycle',
      points: 20,
      text: `$C_n$ is the cycle with $n$ vertices. A coloring is proper if neighbors get different colors. Let $P_n(k)$ be the number of proper colorings of $C_n$ with $k$ colors.

(a) By cutting one edge, show that $P_{n+1}(k) = k(k-1)^n - P_n(k)$ for $n \\ge 3$.

(b) Show that $P_n(k) = (k-1)^n + (-1)^n (k-1)$ for $n \\ge 3$.`,
      models: [
        {
          name: 'Color the graph',
          view: '2d',
          hint: 'Click a vertex to change its color',
          vars: {
            f: { v: 'cycle', options: Object.keys(GRAPHS), label: 'graph' },
            n: { ...v(6, 3, 10), label: 'vertices' },
            k: { ...v(3, 1, 6), label: 'colors' },
          },
          layers: [{ type: 'graph', family: '$f', n: 'n', k: 'k' }],
          readout: ['Proper colorings: {P}', 'Edges that clash: {D}'],
        },
        {
          name: 'Count by colors',
          view: '2d',
          vars: { n: { ...v(5, 3, 10), label: 'vertices' }, K: { ...v(5, 2, 10), label: 'colors, up to' } },
          range: { x: [0.4, 'K+0.6'] },
          exprs: [ex('P_k=(k-1)^n+(-1)^n(k-1)', 0, { from: 1, to: 'K', as: 'bars' })],
          readout: ['P({K}) = {(K-1)^n+(-1)^n*(K-1)}'],
        },
      ],
      plan: [
        'Count the colorings of a path first.',
        'Glue the two ends together, and see what goes wrong when they have the same color.',
        'Turn that into the recurrence in part (a).',
        'Use the recurrence as the induction step for part (b).',
      ],
      proof: `**Claim.** $P_n(k) = (k-1)^n + (-1)^n (k-1)$ for $n \\ge 3$.

**Proof.** We use induction on $n$.

For $n = 3$, all three vertices need different colors, so $P_3(k) = k(k-1)(k-2)$, which equals $(k-1)^3 - (k-1)$.

Suppose the formula holds for $n$. By part (a),
$$P_{n+1}(k) = k(k-1)^n - (k-1)^n - (-1)^n (k-1).$$

The first two terms make $(k-1)^{n+1}$, so
$$P_{n+1}(k) = (k-1)^{n+1} + (-1)^{n+1}(k-1).$$`,
    },
    {
      id: 4,
      name: 'Sums of odd numbers',
      points: 10,
      text: `Show that the sum of the first $n$ odd numbers is $n^2$:
$$1 + 3 + 5 + \\cdots + (2n - 1) = n^2.$$

Give one proof by induction and one by counting the squares of an $n \\times n$ board.`,
      models: [
        {
          name: 'Square of L-shapes',
          view: '2d',
          vars: { n: v(6, 1, 20) },
          layers: [{ type: 'squares', n: 'n' }],
          readout: ['Last L-shape: {2n-1} squares', 'Total: {n^2}'],
        },
        {
          name: 'Running total',
          view: '2d',
          vars: { N: { ...v(8, 2, 20), label: 'terms, up to' } },
          range: { x: [0, 'N+0.8'] },
          exprs: [ex('S_n=\\sum_{i=1}^{n}(2i-1)', 0, { from: 1, to: 'N', as: 'bars' }), ex('y=x^2', 1)],
          readout: ['Sum of {N} terms = {N^2}'],
        },
      ],
      plan: [
        'Check $n = 1, 2, 3$.',
        'Write the sum for $n + 1$ in terms of the sum for $n$.',
        'For the second proof, cut the board into L-shapes and count each one.',
      ],
      proof: `**Claim.** $1 + 3 + \\cdots + (2n-1) = n^2$.

**Proof.** We use induction on $n$. For $n = 0$ both sides are $0$.

Suppose the claim holds for $n$. The next odd number is $2n + 1$, so the sum of the first $n + 1$ odd numbers is
$$n^2 + (2n + 1) = (n+1)^2.$$`,
    },
    {
      id: 5,
      name: 'Paths and a surface',
      points: 20,
      text: `Let $L(m, n)$ be the number of paths from $(0,0)$ to $(m,n)$ that only step right or up.

(a) Show that $L(m, n) = L(n, m)$.

(b) Show that for $|x| + |y| < 1$,
$$\\sum_{m, n \\ge 0} L(m, n)\\, x^m y^n = \\frac{1}{1 - x - y}.$$`,
      models: [
        {
          name: 'Generating function',
          view: '3d',
          vars: { N: { ...v(3, 0, 24), label: 'terms, up to degree' } },
          range: { x: [-0.4, 0.4], y: [-0.4, 0.4], z: [0, 5.1] },
          exprs: [ex('z=\\sum_{i=0}^{N}(x+y)^i', 0), ex('z=\\frac{1}{1-x-y}', 1, { alpha: 0.28 })],
          readout: ['Gap at (0.4, 0.4): {5 - sum(i,0,N,0.8^i)}'],
        },
        {
          name: 'Lattice paths',
          view: '2d',
          vars: {
            m: { ...v(5, 1, 9), label: 'steps right' },
            n: { ...v(4, 1, 9), label: 'steps up' },
            p: { ...v(40, 1, 126), label: 'path number' },
          },
          layers: [{ type: 'lattice', m: 'm', n: 'n', p: 'p' }],
          readout: ['L({m}, {n}) = {binom(m+n,n)}', 'Path {mod(p-1,binom(m+n,n))+1} of {binom(m+n,n)}'],
        },
      ],
      plan: [
        'Find $L(2, 1)$ and $L(1, 2)$ by drawing the paths.',
        'Look for a way to turn one kind of path into the other.',
        'For part (b), group the terms with $m + n = d$.',
        'Recognize a geometric series.',
      ],
      proof: `**Claim.** $L(m, n) = L(n, m)$.

**Proof.** Reflect each path across the line $y = x$. A step right becomes a step up, and a step up becomes a step right.

So a path to $(m, n)$ becomes a path to $(n, m)$. Reflecting twice gives back the first path, so this is a bijection.`,
    },
  ],
};

/* the sample as a typed document. The Lab finds the problems in it the same way as in any other file */
HOMEWORK.source =
  `# ${HOMEWORK.title}\n\n${HOMEWORK.sub}\n\n${HOMEWORK.note}\n\n` +
  HOMEWORK.problems.map((p) => `${p.id}. ${p.name} (${p.points} points)\n\n${p.text}`).join('\n\n');

/* ideas offered beside a proof. Each is matched against what is being written and the selected problem */
const IDEAS = [
  [
    'Mathematical induction',
    'Show the claim for the first case. Then show that if it holds for $n$, it holds for $n + 1$.',
    /induct|for all \$?n|n \+ 1|base case|\bge 1|\bge 0/i,
  ],
  [
    'Strong induction',
    'In the step for $n$, you may use the claim for every smaller value. Check that each value you use is covered by a base case.',
    /strong|n-2|n - 2|smaller values|recurr|fib/i,
  ],
  [
    'Recurrence by cases',
    'Sort the objects by how they end, and count each group with a smaller version of the problem.',
    /tiling|domino|recurr|T\(n|last (column|step|tile)|ways to/i,
  ],
  [
    'Fibonacci numbers',
    '$F_0 = 0$, $F_1 = 1$ and $F_{n} = F_{n-1} + F_{n-2}$. Then $F_n < 2^n$.',
    /fibonacci|T\(n-1\)|T\(n - 1\)|2 \\times n|domino/i,
  ],
  [
    'Bijection principle',
    'Two finite sets have the same size when there is a one-to-one matching between them.',
    /biject|one-to-one|reflect|match|same number|paths?/i,
  ],
  [
    'Pigeonhole principle',
    'If more than $n$ objects go into $n$ boxes, some box holds at least two.',
    /pigeon|at least two|boxes|must share|same remainder/i,
  ],
  [
    'Euler’s formula',
    'A connected planar graph, or a solid without holes, has $V - E + F = 2$.',
    /euler|planar|faces?|vertices, |V - E|solid|polyhed/i,
  ],
  [
    'Handshake lemma',
    'The degrees of a graph add up to twice the number of edges: $\\sum \\deg(v) = 2E$.',
    /degree|deg|handshak|edges? meet|2E|regular/i,
  ],
  ['Inclusion and exclusion', '$|A \\cup B| = |A| + |B| - |A \\cap B|$.', /union|either|neither|overlap|\\cup|\\cap|exclu/i],
  [
    'Deletion and contraction',
    'For an edge $e$ of $G$, $P(G, k) = P(G - e, k) - P(G / e, k)$.',
    /color|chromatic|P_n|cutting (one|an) edge|contract/i,
  ],
  ['Colorings of a tree', 'A tree with $n$ vertices has $k(k-1)^{n-1}$ proper colorings with $k$ colors.', /color|path|tree|chromatic/i],
  [
    'Trees have $n - 1$ edges',
    'A connected graph with $n$ vertices is a tree exactly when it has $n - 1$ edges.',
    /\btrees?\b|spanning|acyclic|no cycles/i,
  ],
  ['Binomial theorem', '$(x + y)^n = \\sum_{k=0}^{n} \\binom{n}{k} x^k y^{n-k}$.', /binom|\(x ?\+ ?y\)|choose|expand/i],
  ['Pascal’s rule', '$\\binom{n}{k} = \\binom{n-1}{k-1} + \\binom{n-1}{k}$.', /pascal|binom|lattice|paths?|step right/i],
  [
    'Geometric series',
    'For $|x| < 1$, $\\sum_{n \\ge 0} x^n = \\frac{1}{1 - x}$.',
    /geometric|1 - x|generating|\\sum_\{?n|series|2\^\{?n-1/i,
  ],
  [
    'Product of generating functions',
    'If $A(x)$ counts one part and $B(x)$ the other, $A(x)B(x)$ counts pairs by total size.',
    /generating|coefficient|series|partition|compos/i,
  ],
  ['Sum of the first $n$ numbers', '$1 + 2 + \\cdots + n = \\frac{n(n+1)}{2}$.', /odd numbers|1 \+ 2|1 \+ 3|sum of the first|\\cdots/i],
  ['Difference of squares', '$(n+1)^2 - n^2 = 2n + 1$.', /n\^2|square|2n ?[+-] ?1|odd/i],
  [
    'Proof by contradiction',
    'Suppose the claim is false, and look for something impossible.',
    /contradict|suppose not|irrational|cannot|no such/i,
  ],
  ['Contrapositive', '“If A then B” says the same as “if not B then not A”.', /if .* then|implies|\\implies|contrapos/i],
  [
    'Division algorithm',
    'For $b > 0$, every $a$ is $a = qb + r$ with $0 \\le r < b$, in one way only.',
    /divis|remainder|mod|even|parity|multiple/i,
  ],
  ['Triangle inequality', '$|a + b| \\le |a| + |b|$.', /\|x|\\left\||absolute|distance|epsilon|\\varepsilon/i],
  [
    'Limit of a sequence',
    '$a_n \\to L$ when for each $\\varepsilon > 0$ there is an $N$ with $|a_n - L| < \\varepsilon$ for all $n > N$.',
    /limit|converge|epsilon|\\varepsilon|\\lim/i,
  ],
  [
    'Mean value theorem',
    "If $f$ is continuous on $[a, b]$ and differentiable inside, some $c$ has $f'(c) = \\frac{f(b) - f(a)}{b - a}$.",
    /derivative|differentiab|mean value|increasing/i,
  ],
  ['Linear independence', '$c_1 v_1 + \\cdots + c_k v_k = 0$ only when every $c_i = 0$.', /linear|independ|basis|span|vector/i],
  ['Rank and nullity', 'For $A$ with $n$ columns, $\\operatorname{rank} A + \\dim \\ker A = n$.', /rank|kernel|null|dimension|matrix/i],
];

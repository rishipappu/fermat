/* The sample homework of the tutorial, in place of the usual one. Its problems are adapted from "Discrete Mathematics: An Open
   Introduction" by Oscar Levin and have the same licence, CC BY-SA 4.0. See CREDITS.md. */
{
  const slide = (v, min, max, step, label) => ({ v, min, max, step, ...(label && { label }) });
  Object.assign(HOMEWORK, {
    title: 'Homework 1',
    sub: 'Based on Discrete Mathematics by Oscar Levin, CC BY-SA 4.0. The problems were adapted for this tutorial.',
    note: 'The degree of a vertex is the number of edges that meet there.',
    problems: [
      {
        id: 1,
        name: 'Does the graph exist?',
        points: 16,
        find: ['handshake lemma', 'degree sequence'],
        text: `For each list, say whether a graph can have exactly these degrees, with no loops and no double edges. If it can, give its number of edges.

(a) $4, 4, 3, 3, 3, 2, 1$

(b) $3, 3, 2, 2, 1$

(c) $2, 2, 2, 2$

(d) $3, 3, 3, 3$

(e) $5, 2, 2, 1, 1, 1$

(f) $4, 4, 1, 1$

(g) $3, 3, 3, 3, 3, 3$

(h) nine vertices, each of degree $7$`,
        models: [
          {
            name: 'Everyone shakes hands',
            view: '2d',
            vars: { N: slide(6, 2, 12, 1, 'people, up to') },
            range: { x: [0, 'N+0.8'] },
            exprs: [{ latex: 'H_n=\\frac{n(n-1)}{2}', color: 0, opt: { from: 1, to: 'N', as: 'bars' } }],
            readout: ['{N} people: {N*(N-1)/2} handshakes'],
          },
        ],
        plan: [
          'Add up the degrees. Is the sum even?',
          'Look at the largest degree. Are there enough other vertices?',
          'If nothing rules the list out, try to draw the graph.',
        ],
        proof: '',
      },
      {
        id: 2,
        name: 'Adding powers of two',
        points: 10,
        find: ['mathematical induction', 'proof by induction', 'induction'],
        text: `Prove by induction that
$$2^0 + 2^1 + 2^2 + \\dots + 2^n = 2^{n+1} - 1$$
for every natural number $n$.`,
        models: [
          {
            name: 'Running total',
            view: '2d',
            vars: { N: slide(5, 1, 9, 1, 'last power') },
            range: { x: [-0.8, 'N+0.8'] },
            exprs: [{ latex: 'S_n=2^{n+1}-1', color: 0, opt: { from: 0, to: 'N', as: 'bars' } }],
            readout: ['Sum up to 2^{N} = {2^(N+1)-1}'],
          },
        ],
        plan: [
          'Check the case $n = 0$.',
          'Suppose the formula holds for some $n$.',
          'Add the next power, $2^{n+1}$, to both sides.',
          'Rewrite the right side so that it matches the formula for $n + 1$.',
        ],
        /* the first case is left out on purpose, so that the check has something to find */
        proof: `**Claim.** For every natural number $n$, $2^0 + 2^1 + \\dots + 2^n = 2^{n+1} - 1$.

**Proof.** Suppose the claim holds for some $n$. Adding $2^{n+1}$ to both sides gives
$$2^0 + 2^1 + \\dots + 2^n + 2^{n+1} = 2^{n+1} - 1 + 2^{n+1} = 2^{n+2} - 1.$$

This is the claim for $n + 1$, so it holds for every $n$ by induction.`,
      },
      {
        id: 3,
        name: 'Solids made of triangles',
        points: 15,
        find: ['regular polyhedra', 'polyhedra', 'polyhedron'],
        text: `All faces of a regular solid are triangles, and $y$ of them meet at each corner. If it has $x$ faces, Euler's formula gives
$$y = \\frac{6x}{4 + x}.$$

(a) How many triangles meet at each corner when there are $8$ faces?

(b) How many faces are there when $5$ triangles meet at each corner?

(c) Why can't $6$ triangles meet at each corner?`,
        models: [
          {
            name: 'Triangles at a corner',
            view: '2d',
            vars: { c: slide(3, 1, 7, 0.1) },
            range: { x: [0, 26], y: [0, 7] },
            exprs: [
              { latex: 'y=\\frac{6x}{4+x}', color: 0 },
              { latex: 'y=c', color: 1 },
            ],
          },
        ],
        plan: [
          'Put $x = 8$ into the formula.',
          'For part (b), set $y = 5$ and solve for $x$.',
          'For part (c), compare $6x$ with $6(4 + x)$.',
        ],
        proof: '',
      },
      {
        id: 4,
        name: 'The octahedron',
        points: 10,
        find: ['octahedron', 'polyhedra', 'euler'],
        text: `The surface $|x| + |y| + |z| = 2$ is a regular octahedron.

(a) Count its corners, edges and faces, and check Euler's formula $v - e + f = 2$.

(b) What shape do you get when you cut it with the plane $z = 1$?`,
        models: [
          {
            name: 'Octahedron and plane',
            view: '3d',
            vars: { k: slide(1, -2, 2, 0.1) },
            range: { x: [-2.2, 2.2], y: [-2.2, 2.2], z: [-2.2, 2.2] },
            exprs: [
              { latex: '|x|+|y|+|z|=2', color: 0 },
              { latex: 'z=k', color: 1, opt: { alpha: 0.4 } },
            ],
          },
        ],
        plan: [
          'Find the points where two of $x$, $y$ and $z$ are $0$.',
          'Count one face for each choice of signs.',
          'Put $z = 1$ into the equation and draw what is left.',
        ],
        proof: '',
      },
    ],
  });
  HOMEWORK.source =
    `# ${HOMEWORK.title}\n\n${HOMEWORK.sub}\n\n${HOMEWORK.note}\n\n` +
    HOMEWORK.problems.map((p) => `${p.id}. ${p.name} (${p.points} points)\n\n${p.text}`).join('\n\n');
}

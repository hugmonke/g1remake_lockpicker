// Helper: JS compares arrays by reference, so serialize states for Set/Map lookups
function stateKey(state) {
  return state.join(",");
}

export const Direction = Object.freeze({
  RIGHT: "R",
  LEFT: "L",
});

export class LockConfiguration {
  static DEFAULT_MIN_BOUND = 0;
  static DEFAULT_MAX_BOUND = 6;

  /**
   * @param {Record<number, number[]> | Map<number, number[]>} rules
   * @param {number} [minBound=0]
   * @param {number} [maxBound=6]
   */
  constructor(
    rules,
    minBound = LockConfiguration.DEFAULT_MIN_BOUND,
    maxBound = LockConfiguration.DEFAULT_MAX_BOUND
  ) {
    this.minBound = minBound;
    this.maxBound = maxBound;

    const rawEntries =
      rules instanceof Map ? Array.from(rules.entries()) : Object.entries(rules);
    const normalizedRules = new Map();

    if (rawEntries.length > 0) {
      const keyLength = rawEntries.length;
      const firstRule = rawEntries[0][1];

      if (!Array.isArray(firstRule)) {
        throw new TypeError("Bad ruleset: Each rule must be an array!");
      }

      const ruleLength = firstRule.length;

      if (keyLength !== ruleLength) {
        throw new Error("Bad ruleset: Rule length must match slider amount!");
      }

      for (const [, rule] of rawEntries) {
        if (!Array.isArray(rule)) {
          throw new TypeError("Bad ruleset: Each rule must be an array!");
        }
        if (rule.length !== ruleLength) {
          throw new Error("Bad ruleset: All rule arrays must be the same length!");
        }
      }

      if (ruleLength > this.maxBound + 1 || ruleLength === 0) {
        throw new Error(
          `Bad ruleset: Wrong amount of rules! Got ${ruleLength} rules`
        );
      }
    }

    for (const [rawKey, rule] of rawEntries) {
      const key = Number(rawKey);
      for (let i = 0; i < rule.length; i++) {
        if (rule[i] !== 0 && Math.abs(rule[i]) !== 1) {
          throw new Error(
            "Bad ruleset: Slider cannot move more than one hole per cycle!"
          );
        }
        if (key === i && rule[i] !== 1) {
          throw new Error("Bad ruleset: Slider must be movable!");
        }
      }
      normalizedRules.set(key, Object.freeze([...rule]));
    }

    this.rules = normalizedRules;
    Object.freeze(this);
  }
}

export class LockStartState {
  /**
   * @param {number[]} state
   */
  constructor(state) {
    this.state = Object.freeze([...state]);
    Object.freeze(this);
  }
}

export class Move {
  /**
   * @param {number} sliderIdx
   * @param {string} direction - Direction.RIGHT or Direction.LEFT
   */
  constructor(sliderIdx, direction) {
    if (
      sliderIdx < LockConfiguration.DEFAULT_MIN_BOUND ||
      sliderIdx > LockConfiguration.DEFAULT_MAX_BOUND
    ) {
      throw new Error(
        `sliderIdx must be in range [${LockConfiguration.DEFAULT_MIN_BOUND}, ${LockConfiguration.DEFAULT_MAX_BOUND}], got ${sliderIdx}.`
      );
    }
    this.sliderIdx = sliderIdx;
    this.direction = direction;
    Object.freeze(this);
  }

  toString() {
    return `${this.sliderIdx + 1}${this.direction}`;
  }
}

export class Graph {
  /**
   * @param {LockConfiguration} config
   */
  constructor(config) {
    this.config = config;
  }

  /**
   * Verifies if lock is within its physical limits
   * @param {number[]} state
   */
  validateState(state) {
    if (!state || state.length === 0) {
      throw new Error("State cannot be empty.");
    }

    const firstRule = this.config.rules.values().next().value;
    const rulesLength = firstRule ? firstRule.length : 0;

    if (state.length !== rulesLength) {
      throw new Error(
        `State length ${state.length} does not match lock dimensions (${rulesLength}).`
      );
    }

    for (const val of state) {
      if (val < this.config.minBound || val > this.config.maxBound) {
        throw new Error(
          `State value must be in range [${this.config.minBound}, ${this.config.maxBound}], got ${val}.`
        );
      }
    }
  }

  /**
   * @param {number[]} state
   * @returns {Generator<[number[], Move]>}
   */
  *getNeighbours(state) {
    for (const [ruleIdx, ruleTuple] of this.config.rules.entries()) {
      for (const direction of [Direction.LEFT, Direction.RIGHT]) {
        const mul = direction === Direction.RIGHT ? 1 : -1;
        const newLockState = [];
        let lockValid = true;

        for (let i = 0; i < state.length; i++) {
          const newVal = state[i] + mul * ruleTuple[i];
          if (newVal < this.config.minBound || newVal > this.config.maxBound) {
            lockValid = false;
            break;
          }
          newLockState.push(newVal);
        }

        if (lockValid) {
          yield [newLockState, new Move(ruleIdx, direction)];
        }
      }
    }
  }

  /**
   * @param {LockStartState} start
   * @returns {Map<string, Array<[number[], Move]>>}
   */
  buildGraph(start) {
    this.validateState(start.state);
    const adjacencyMap = new Map();
    const startKey = stateKey(start.state);
    const visited = new Set([startKey]);
    const queue = [start.state];
    let head = 0;

    while (head < queue.length) {
      const currentState = queue[head++];
      const currentKey = stateKey(currentState);
      const neighbours = [];
      adjacencyMap.set(currentKey, neighbours);

      for (const [neighbour, move] of this.getNeighbours(currentState)) {
        neighbours.push([neighbour, move]);
        const neighbourKey = stateKey(neighbour);
        if (!visited.has(neighbourKey)) {
          visited.add(neighbourKey);
          queue.push(neighbour);
        }
      }
    }

    return adjacencyMap;
  }

  toString() {
    return `${this.constructor.name}(${JSON.stringify(
      Object.fromEntries(this.config.rules)
    )})`;
  }
}

export class Solution {
  /**
   * @param {number[]} endState
   */
  constructor(endState) {
    this.goal = Object.freeze([...endState]);
    this.goalKey = stateKey(endState);
  }

  /**
   * @param {Graph} graph
   * @param {LockStartState} start
   * @returns {[number[][], Move[]] | null}
   */
  bfs(graph, start) {
    graph.validateState(start.state);
    const startKey = stateKey(start.state);

    if (startKey === this.goalKey) {
      return [[start.state], []];
    }

    const queue = [start.state];
    let head = 0;
    const visitedNodes = new Set([startKey]);
    const parentOf = new Map();

    let lockSolved = false;

    while (head < queue.length) {
      const currentNode = queue[head++];
      const currentKey = stateKey(currentNode);

      if (currentKey === this.goalKey) {
        lockSolved = true;
        break;
      }

      for (const [childNode, move] of graph.getNeighbours(currentNode)) {
        const childKey = stateKey(childNode);
        if (!visitedNodes.has(childKey)) {
          visitedNodes.add(childKey);
          parentOf.set(childKey, [currentNode, move]);
          queue.push(childNode);
        }
      }
    }

    if (!lockSolved) {
      return null;
    }

    let node = this.goal;
    let nodeKey = this.goalKey;
    const solutionStates = [];
    const solutionMoves = [];

    while (nodeKey !== startKey) {
      solutionStates.push(node);
      const [prevNode, move] = parentOf.get(nodeKey);
      solutionMoves.push(move);
      node = prevNode;
      nodeKey = stateKey(node);
    }

    solutionStates.push(start.state);
    solutionStates.reverse();
    solutionMoves.reverse();

    return [solutionStates, solutionMoves];
  }
  
}

export function solveLock(startState, rules) {
  const config = new LockConfiguration(rules);
  const start = new LockStartState(startState);
  const end = Array(config.rules.size).fill(3);

  const graph = new Graph(config);
  const solver = new Solution(end);
  const solution = solver.bfs(graph, start);

  if (!solution) {
    return { solution: null };
  }

  const [states, moves] = solution;
  const formattedMoves = moves.map((m) => ({
    slider_idx: m.sliderIdx,
    direction: m.direction,
  }));

  return { solution: [states, formattedMoves] };
}
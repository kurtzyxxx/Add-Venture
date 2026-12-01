export interface Problem {
  num1: number;
  num2: number;
  correctAnswer: number;
  isMissingPart?: boolean; // Used for Number Bonds
}

export abstract class ProblemGenerator {
  public abstract generateProblem(difficulty: number): Problem;
  public abstract generateProblemFromAddend(baseAddend: number, operand: number): Problem;
}

export class CountAllGenerator extends ProblemGenerator {
  public generateProblem(difficulty: number): Problem {
    const baseAddend = Math.floor(difficulty);
    const other = Math.floor(Math.random() * 9) + 1; // 1 to 9
    return this.generateProblemFromAddend(baseAddend, other);
  }

  public generateProblemFromAddend(baseAddend: number, operand: number): Problem {
    const isFirstLarger = Math.random() > 0.5;
    return {
      num1: isFirstLarger ? baseAddend : operand,
      num2: isFirstLarger ? operand : baseAddend,
      correctAnswer: baseAddend + operand
    };
  }
}

export class CountOnGenerator extends ProblemGenerator {
  public generateProblem(difficulty: number): Problem {
    const baseAddend = Math.floor(difficulty);
    const other = Math.floor(Math.random() * 9) + 1; // 1 to 9
    return this.generateProblemFromAddend(baseAddend, other);
  }

  public generateProblemFromAddend(baseAddend: number, operand: number): Problem {
    const isFirstLarger = Math.random() > 0.5;
    return {
      num1: isFirstLarger ? baseAddend : operand,
      num2: isFirstLarger ? operand : baseAddend,
      correctAnswer: baseAddend + operand
    };
  }
}

export class NumberBondsGenerator extends ProblemGenerator {
  public generateProblem(difficulty: number): Problem {
    const baseAddend = Math.floor(difficulty);
    const other = Math.floor(Math.random() * 9) + 1; // 1 to 9
    return this.generateProblemFromAddend(baseAddend, other);
  }

  public generateProblemFromAddend(baseAddend: number, operand: number): Problem {
    const total = baseAddend + operand;
    return {
      num1: total, 
      num2: baseAddend, 
      correctAnswer: operand,
      isMissingPart: true
    };
  }
}

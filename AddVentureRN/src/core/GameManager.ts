import { SaveSystem, LearnerProfile, SessionRecord } from './SaveSystem';
import { AdaptiveDifficultyEngine, TARGET_RESPONSE_MS } from './AdaptiveDifficultyEngine';
import { HintManager, HintContext } from './HintManager';
import { FeedbackManager } from './FeedbackManager';
import {
  ProblemGenerator,
  CountAllGenerator,
  CountOnGenerator,
  NumberBondsGenerator,
  Problem,
} from './ProblemGenerator';
import { AudioManager } from './AudioManager';

export { TARGET_RESPONSE_MS };
export const MAX_ACTIVITIES_PER_SESSION = 10;

// ── Mastery Queue ─────────────────────────────────────────────────────────────
// Tracks problems the learner has failed. Each entry records how many consecutive
// correct answers they've given for that same concept since it was queued.
export interface MasteryItem {
  originalProblem: Problem;
  consecutiveCorrect: number;
  totalAttempts: number;
}

export interface SessionIncorrectProblem extends Problem {
  givenAnswer: number;
  strategy: string;
}

export class GameManager {
  private static instance: GameManager;

  public saveSystem: SaveSystem;
  public adaptiveDifficultyEngine: AdaptiveDifficultyEngine;
  public hintManager: HintManager;
  public feedbackManager: FeedbackManager;

  private generators: Record<string, ProblemGenerator>;

  public currentStrategy: string = 'COUNT_ALL';
  private sessionStartTime: number = 0;

  // Per-session mastery queue (not persisted; resets when the session ends)
  private masteryQueue: MasteryItem[] = [];
  private sessionIncorrectProblems: SessionIncorrectProblem[] = [];

  // Session-locked difficulty parameters
  public sessionAddendLevel: number = 1;
  public sessionOperands: number[] = [];

  // Random Mastery Mode tracking
  private lastRandomProblem: Problem | null = null;
  public lastSessionJustMastered: boolean = false;

  // Active unanswered problem per strategy (retained across Home navigation & Help tutorial)
  private activeProblems: Record<string, { problem: Problem; isMastery: boolean } | null> = {};
  private initializedSessions: Set<string> = new Set();

  // Dynamic countdown timer limit
  public sessionTimerLimit: number = 120;

  private constructor() {
    this.saveSystem = new SaveSystem();
    this.adaptiveDifficultyEngine = new AdaptiveDifficultyEngine();
    this.hintManager = new HintManager();
    this.feedbackManager = new FeedbackManager();

    this.generators = {
      COUNT_ALL: new CountAllGenerator(),
      COUNT_ON: new CountOnGenerator(),
      NUMBER_BONDS: new NumberBondsGenerator(),
    };
  }

  public static getInstance(): GameManager {
    if (!GameManager.instance) {
      GameManager.instance = new GameManager();
    }
    return GameManager.instance;
  }

  public async initialize(): Promise<void> {
    await this.saveSystem.initialize();
  }

  public startSession(strategy: string): void {
    this.currentStrategy = strategy;

    // Retain in-progress session & unanswered problem when returning from Home screen
    if (this.initializedSessions.has(strategy) && this.activeProblems[strategy]) {
      return;
    }

    this.initializedSessions.add(strategy);
    this.sessionStartTime = Date.now();
    this.masteryQueue = [];
    this.sessionIncorrectProblems = [];
    this.sessionTimerLimit = 120; // reset to 2 mins at the start of a session

    // Lock the addend level for the session based on current difficulty
    const record = this.saveSystem.getProgress(strategy);
    this.sessionAddendLevel = Math.floor(record.currentDifficulty);
    this.lastRandomProblem = null;

    // Create a shuffled deck of operands 1 through 9, plus one random duplicate to make 10
    const baseOperands = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    const extraOperand = Math.floor(Math.random() * 9) + 1;
    this.sessionOperands = [...baseOperands, extraOperand].sort(() => Math.random() - 0.5);
  }

  public getActiveProblem(strategy: string = this.currentStrategy): { problem: Problem; isMastery: boolean } | null {
    return this.activeProblems[strategy] ?? null;
  }

  public setActiveProblem(problem: Problem, isMastery: boolean = false, strategy: string = this.currentStrategy): void {
    this.activeProblems[strategy] = { problem, isMastery };
  }

  public clearActiveProblem(strategy: string = this.currentStrategy): void {
    this.activeProblems[strategy] = null;
  }

  public generateProblem(): Problem {
    const generator = this.generators[this.currentStrategy];
    if (!generator) throw new Error('Invalid strategy: ' + this.currentStrategy);

    const isMastered = this.saveSystem.isStrategyMastered(this.currentStrategy);
    if (isMastered) {
      // Random Mastery Mode: randomize both addend (1–9) and operand (1–9), avoiding immediate exact repeats
      let candidate: Problem;
      let attempts = 0;
      do {
        const randAddend = Math.floor(Math.random() * 9) + 1;
        const randOperand = Math.floor(Math.random() * 9) + 1;
        candidate = generator.generateProblemFromAddend(randAddend, randOperand);
        attempts++;
      } while (
        attempts < 6 &&
        this.lastRandomProblem &&
        candidate.num1 === this.lastRandomProblem.num1 &&
        candidate.num2 === this.lastRandomProblem.num2 &&
        candidate.correctAnswer === this.lastRandomProblem.correctAnswer
      );
      this.lastRandomProblem = candidate;
      return candidate;
    }

    // Pop a unique operand from the deck. If exhausted, pick random.
    const operand = this.sessionOperands.length > 0 
      ? this.sessionOperands.pop()! 
      : Math.floor(Math.random() * 9) + 1;
      
    return generator.generateProblemFromAddend(this.sessionAddendLevel, operand);
  }

  /**
   * Generate a "similar" problem to the original — same concept, operands shifted by ±1.
   * Ensures the new problem has a different answer to avoid exact repetition.
   */
  public generateSimilarProblem(original: Problem): Problem {
    const generator = this.generators[this.currentStrategy];
    const isMastered = this.saveSystem.isStrategyMastered(this.currentStrategy);
    let attempt = 0;
    while (attempt < 10) {
      const randomAddend = isMastered ? Math.floor(Math.random() * 9) + 1 : this.sessionAddendLevel;
      const randomOperand = Math.floor(Math.random() * 9) + 1;
      const candidate = generator.generateProblemFromAddend(randomAddend, randomOperand);
      // Accept if it targets the same approximate range but has a different answer
      const diff = Math.abs(candidate.correctAnswer - original.correctAnswer);
      if (diff <= 2 && diff >= 0 && candidate.correctAnswer !== original.correctAnswer) {
        return candidate;
      }
      attempt++;
    }
    // Fallback: return a fresh problem
    const fallbackAddend = isMastered ? Math.floor(Math.random() * 9) + 1 : this.sessionAddendLevel;
    const fallbackOperand = Math.floor(Math.random() * 9) + 1;
    return generator.generateProblemFromAddend(fallbackAddend, fallbackOperand);
  }

  // ── Mastery Queue API ────────────────────────────────────────────────────

  /** Call when a learner fails a problem (all tries exhausted). Adds it to the mastery queue. */
  public addToMasteryQueue(problem: Problem): void {
    // Don't double-add the same problem
    const exists = this.masteryQueue.find(
      item =>
        item.originalProblem.num1 === problem.num1 &&
        item.originalProblem.num2 === problem.num2 &&
        item.originalProblem.correctAnswer === problem.correctAnswer
    );
    if (!exists) {
      this.masteryQueue.push({ originalProblem: problem, consecutiveCorrect: 0, totalAttempts: 0 });
    }
  }

  /** Returns the next problem from the mastery queue (as a similar variant), or null if empty. */
  public getNextMasteryProblem(): Problem | null {
    if (this.masteryQueue.length === 0) return null;
    const item = this.masteryQueue[0];
    item.totalAttempts++;
    // Serve similar variants (not identical) to keep it educational
    return this.generateSimilarProblem(item.originalProblem);
  }

  /** True if the mastery queue has pending items. */
  public hasMasteryItems(): boolean {
    return this.masteryQueue.length > 0;
  }

  /**
   * Records a correct answer on a mastery item.
   * If the item reaches 3 consecutive correct answers, it is removed (mastered).
   * Returns true if the item was just mastered.
   */
  public recordMasteryCorrect(problem: Problem): boolean {
    const idx = this.masteryQueue.findIndex(
      item =>
        Math.abs(item.originalProblem.correctAnswer - problem.correctAnswer) <= 2
    );
    if (idx === -1) return false;
    this.masteryQueue[idx].consecutiveCorrect++;
    if (this.masteryQueue[idx].consecutiveCorrect >= 3) {
      this.masteryQueue.splice(idx, 1);
      return true; // mastered!
    }
    return false;
  }

  /** Records an incorrect answer on a mastery item (resets its consecutive counter). */
  public recordMasteryIncorrect(problem: Problem): void {
    const idx = this.masteryQueue.findIndex(
      item =>
        Math.abs(item.originalProblem.correctAnswer - problem.correctAnswer) <= 2
    );
    if (idx !== -1) {
      this.masteryQueue[idx].consecutiveCorrect = 0;
    }
  }

  /** Returns the consecutive-correct count for the current front-of-queue mastery item. */
  public getMasteryProgress(): { consecutiveCorrect: number; needed: number } | null {
    if (this.masteryQueue.length === 0) return null;
    return { consecutiveCorrect: this.masteryQueue[0].consecutiveCorrect, needed: 3 };
  }

  // ── Session State ────────────────────────────────────────────────────────

  private getCurrentProgress() {
    return this.saveSystem.getProgress(this.currentStrategy);
  }

  public getSessionActivityCount(): number {
    return this.getCurrentProgress().sessionActivitiesCount;
  }

  public getSessionHintsRemaining(): number {
    return this.saveSystem.getSessionHintsRemaining(this.currentStrategy);
  }

  public async consumeSessionHint(): Promise<number> {
    return this.saveSystem.consumeSessionHint(this.currentStrategy);
  }

  public getSessionIncorrectProblems(): SessionIncorrectProblem[] {
    return [...this.sessionIncorrectProblems];
  }

  public isSessionComplete(): boolean {
    return this.getSessionActivityCount() >= MAX_ACTIVITIES_PER_SESSION;
  }

  public static starsForTry(tryNumber: number, isCorrect: boolean): number {
    if (!isCorrect) return 0;
    if (tryNumber === 1) return 3;
    if (tryNumber === 2) return 2;
    if (tryNumber === 3) return 1;
    return 0;
  }

  // ── Answer Submission ────────────────────────────────────────────────────

  public async submitAnswer(
    isCorrect: boolean,
    tryNumber: number,
    responseTimeMs: number,
    problem: Problem,
    givenAnswer: number,
    forceResolve = false,
  ): Promise<{ feedback: string; starsEarned: number }> {
    const profile = this.saveSystem.getProfile();
    const starsEarned = GameManager.starsForTry(tryNumber, isCorrect);

    if (isCorrect) {
      this.playSuccessSound();
      profile.consecutiveCorrect++;
      profile.consecutiveWrong = 0;
      profile.totalStars += starsEarned;
    } else {
      this.recordSessionIncorrectProblem(problem, givenAnswer);
      profile.consecutiveCorrect = 0;
      profile.consecutiveWrong++;
    }

    const activityResolved = forceResolve || isCorrect;
    if (activityResolved) {
      this.clearActiveProblem(this.currentStrategy);
      // Dynamic timer adjustment
      if (isCorrect) {
        this.sessionTimerLimit = Math.max(15, this.sessionTimerLimit - 5); // reduce by 5s, min 15s
      } else {
        this.sessionTimerLimit += 5; // increase by 5s
      }

      await this.saveSystem.saveProfile(profile);
      await this.saveSystem.recordActivity(
        this.currentStrategy,
        isCorrect,
        starsEarned,
        tryNumber,
        responseTimeMs,
        problem.num1,
        problem.num2,
        givenAnswer,
        problem.correctAnswer
      );
    } else {
      await this.saveSystem.saveProfile(profile);
    }

    return {
      feedback: this.feedbackManager.getFeedback(isCorrect),
      starsEarned,
    };
  }

  public getHint(problem: Problem, context?: HintContext): string {
    return this.hintManager.getHint(this.currentStrategy, problem, context);
  }

  private async playSuccessSound() {
    try {
      AudioManager.stopSpeech();
    } catch (e) {
      console.log('Success sound failed', e);
    }
  }

  /**
   * Call ONLY when finishing a full 10-activity session.
   * Returns stats for the summary screen, then resets the batch counters.
   */
  public async completeAndResetSession(): Promise<SessionRecord> {
    this.masteryQueue = [];
    this.sessionIncorrectProblems = [];
    this.activeProblems[this.currentStrategy] = null;
    this.initializedSessions.delete(this.currentStrategy);
    const sessionRecord = await this.saveSystem.completeAndResetSession(this.currentStrategy);
    
    // Evaluate session performance and potentially level up or unlock Random Mastery Mode
    const record = this.saveSystem.getProgress(this.currentStrategy);
    const prevMastered = !!record.masteredAllLevels;

    if (!prevMastered && Math.floor(record.currentDifficulty) >= 9 && sessionRecord.accuracyPct >= 70) {
      await this.saveSystem.markStrategyMastered(this.currentStrategy);
      this.lastSessionJustMastered = true;
    } else {
      this.lastSessionJustMastered = false;
      if (!prevMastered) {
        const newDifficulty = this.adaptiveDifficultyEngine.evaluateSession(
          record.currentDifficulty,
          sessionRecord.accuracyPct,
          sessionRecord.avgResponseTimeMs
        );
        await this.saveSystem.updateStrategyDifficulty(this.currentStrategy, newDifficulty);
      }
    }
    
    return sessionRecord;
  }

  /** Fast response streak (< 20 s consecutive) from the persisted profile. */
  public getFastResponseStreak(): number {
    return this.saveSystem.getProfile().fastResponseStreak;
  }

  public async resetProgress(): Promise<void> {
    this.currentStrategy = 'COUNT_ALL';
    this.sessionStartTime = Date.now();
    this.masteryQueue = [];
    this.sessionIncorrectProblems = [];
    this.sessionAddendLevel = 1;
    this.sessionOperands = [];
    this.lastRandomProblem = null;
    this.lastSessionJustMastered = false;
    this.activeProblems = {};
    this.initializedSessions.clear();
    this.sessionTimerLimit = 120;
    await this.saveSystem.resetProgress();
  }

  private recordSessionIncorrectProblem(problem: Problem, givenAnswer: number): void {
    const exists = this.sessionIncorrectProblems.some(
      p =>
        p.strategy === this.currentStrategy &&
        p.num1 === problem.num1 &&
        p.num2 === problem.num2 &&
        p.correctAnswer === problem.correctAnswer
    );

    if (!exists) {
      this.sessionIncorrectProblems.push({
        ...problem,
        givenAnswer,
        strategy: this.currentStrategy,
      });
    }
  }
}

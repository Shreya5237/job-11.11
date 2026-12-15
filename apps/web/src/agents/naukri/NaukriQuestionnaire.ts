import type {
  AIModelProvider,
  DiscoveredJob,
  ScreeningQuestionAnswer,
  UUID,
} from '@jobs1111/shared-types';
import { ScreeningAnswerGenerator } from '../../services/ai/SharedAIServices.js';
import type { NaukriProfileManager } from './NaukriProfileManager.js';

export interface NaukriQuestionPrompt {
  questionId: string;
  question: string;
  required?: boolean;
  fieldType?: ScreeningQuestionAnswer['fieldType'];
  options?: string[];
}

export class NaukriQuestionnaire {
  private readonly answerGenerator: ScreeningAnswerGenerator;

  constructor(
    private readonly profileManager: NaukriProfileManager,
    aiProvider: AIModelProvider,
  ) {
    this.answerGenerator = new ScreeningAnswerGenerator(aiProvider);
  }

  public async prepareResponses(
    userId: UUID,
    job: DiscoveredJob,
    customQuestions: NaukriQuestionPrompt[] = [],
  ): Promise<{ answers: ScreeningQuestionAnswer[]; modelIdentifier: string }> {
    const { profile, education, primaryResume } =
      await this.profileManager.loadSharedCandidateContext(userId);

    const naukriDefaultQuestions: NaukriQuestionPrompt[] = [
      ...customQuestions,
      {
        questionId: 'expected_ctc',
        question: 'What is your expected CTC / salary expectation?',
        required: false,
        fieldType: 'text',
      },
    ];

    return this.answerGenerator.generate({
      profile,
      resume: primaryResume,
      education,
      job,
      customQuestions: naukriDefaultQuestions,
    });
  }
}

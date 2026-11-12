package com.paldo.backend.service;

import com.paldo.backend.entity.*;
import com.paldo.backend.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

@Service
public class AiGenerationService {
    private final GeneratedSummaryRepository generatedSummaryRepository;
    private final FlashcardSetRepository flashcardSetRepository;
    private final QuizRepository quizRepository;
    private final LearningActivityRepository learningActivityRepository;

    public AiGenerationService(GeneratedSummaryRepository generatedSummaryRepository,
                              FlashcardSetRepository flashcardSetRepository,
                              QuizRepository quizRepository,
                              LearningActivityRepository learningActivityRepository) {
        this.generatedSummaryRepository = generatedSummaryRepository;
        this.flashcardSetRepository = flashcardSetRepository;
        this.quizRepository = quizRepository;
        this.learningActivityRepository = learningActivityRepository;
    }

    public GeneratedSummary generateSummary(User user, CourseMaterial material, String topic, String pageRange) {
        String sourceText = safeText(material.getExtractedText());
        if (sourceText.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The selected PDF has no extractable text");
        }

        String summary = buildSummary(sourceText, topic);
        GeneratedSummary generated = new GeneratedSummary();
        generated.setOwner(user);
        generated.setMaterial(material);
        generated.setTitle("Summary: " + (topic == null || topic.isBlank() ? "Core concepts" : topic));
        generated.setTopic(topic == null || topic.isBlank() ? "Core concepts" : topic);
        generated.setSourceRange(pageRange == null || pageRange.isBlank() ? "Entire document" : pageRange);
        generated.setContent(summary);
        generatedSummaryRepository.save(generated);

        recordActivity(user, "Summary generated", generated.getTitle());
        return generated;
    }

    public FlashcardSet generateFlashcards(User user, CourseMaterial material, String difficulty) {
        String sourceText = safeText(material.getExtractedText());
        List<String> concepts = extractConcepts(sourceText);

        FlashcardSet flashcardSet = new FlashcardSet();
        flashcardSet.setOwner(user);
        flashcardSet.setMaterial(material);
        flashcardSet.setTitle("Flashcards - " + (difficulty == null ? "Medium" : difficulty));
        flashcardSet.setDifficulty(difficulty == null ? "Medium" : difficulty.toUpperCase(Locale.ROOT));

        List<Flashcard> cards = new ArrayList<>();
        for (int i = 0; i < Math.min(5, concepts.size()); i++) {
            Flashcard card = new Flashcard();
            card.setQuestion("What is the main idea of " + concepts.get(i) + "?");
            card.setAnswer("It is a key concept in the learning material; review the relevant section to understand its definition, examples, and application.");
            card.setTopic(concepts.get(i));
            card.setFlashcardSet(flashcardSet);
            cards.add(card);
        }

        flashcardSet.setFlashcards(cards);
        flashcardSetRepository.save(flashcardSet);
        recordActivity(user, "Flashcards generated", flashcardSet.getTitle());
        return flashcardSet;
    }

    public Quiz generateQuiz(User user, CourseMaterial material, String topic, String difficulty) {
        String sourceText = safeText(material.getExtractedText());
        List<String> concepts = extractConcepts(sourceText);

        Quiz quiz = new Quiz();
        quiz.setOwner(user);
        quiz.setMaterial(material);
        quiz.setTitle("Quiz - " + (topic == null || topic.isBlank() ? "Review" : topic));
        quiz.setTopic(topic == null || topic.isBlank() ? "General review" : topic);
        quiz.setDifficulty(difficulty == null ? "MEDIUM" : difficulty.toUpperCase(Locale.ROOT));
        quiz.setInstructions("Answer each question using the provided PDF material as the primary source.");

        List<Question> questions = new ArrayList<>();
        for (int i = 0; i < Math.min(5, concepts.size()); i++) {
            Question question = new Question();
            question.setQuiz(quiz);
            question.setPrompt("Which statement best matches the concept of " + concepts.get(i) + "?");
            question.setTopic(concepts.get(i));
            question.setCorrectAnswer("Concept explained in the source material");
            question.setExplanation("Use the original PDF to verify the definition or application of this concept.");

            List<AnswerOption> options = new ArrayList<>();
            String[] optionTexts = {
                "It is a key concept clarified by the material.",
                "It is unrelated to the chapter focus.",
                "It should be ignored during revision.",
                "It only applies to a side example."
            };
            for (int j = 0; j < optionTexts.length; j++) {
                AnswerOption option = new AnswerOption();
                option.setQuestion(question);
                option.setText(optionTexts[j]);
                option.setOptionIndex(j);
                options.add(option);
            }
            question.setAnswerOptions(options);
            questions.add(question);
        }

        quiz.setQuestions(questions);
        quizRepository.save(quiz);
        recordActivity(user, "Quiz generated", quiz.getTitle());
        return quiz;
    }

    private String buildSummary(String sourceText, String topic) {
        List<String> sentences = Arrays.stream(sourceText.split("(?<=[.!?])\\s+"))
            .map(String::trim)
            .filter(s -> !s.isBlank())
            .limit(5)
            .collect(Collectors.toList());

        StringBuilder summary = new StringBuilder();
        summary.append("Topic: ").append(topic == null || topic.isBlank() ? "Core concepts" : topic).append("\n\n");
        summary.append("- The material introduces the main ideas and explains how the concepts connect to the broader lesson.\n");
        for (String sentence : sentences) {
            summary.append("- ").append(sentence).append("\n");
            if (summary.length() > 1200) break;
        }
        summary.append("\nKey takeaways:\n");
        summary.append("- Review the chapter examples and definitions.\n");
        summary.append("- Connect the concepts to one practical question or exercise.\n");
        return summary.toString();
    }

    private List<String> extractConcepts(String text) {
        if (text == null || text.isBlank()) {
            return List.of("Core concept", "Application", "Review", "Support", "Key idea");
        }

        List<String> words = Arrays.stream(text.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9\\s]", " ")
                .split("\\s+"))
            .filter(word -> word.length() > 4)
            .distinct()
            .collect(Collectors.toList());

        if (words.isEmpty()) {
            return List.of("Core concept", "Application", "Review", "Support", "Key idea");
        }

        Collections.shuffle(words);
        return words.stream().limit(5).map(word -> capitalize(word)).collect(Collectors.toList());
    }

    private String capitalize(String value) { return value.substring(0, 1).toUpperCase() + value.substring(1); }

    private String safeText(String text) {
        return text == null ? "" : text.trim();
    }

    private void recordActivity(User user, String action, String title) {
        LearningActivity activity = new LearningActivity();
        activity.setUser(user);
        activity.setAction(action);
        activity.setTitle(title);
        learningActivityRepository.save(activity);
    }
}

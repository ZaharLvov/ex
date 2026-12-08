export const practiceTitle = "Когда мысль ходит по кругу";
export const definitionVersion = 2;

export type ExerciseId = "thought-loop" | "values" | "identity" | "plan" | "activity" | "barrier" | "experiment";
type FieldKey = "situation" | "thought" | "reaction" | "consequence" | "action" | "cue"
  | "area" | "value" | "keep" | "resume" | "explore" | "fallback" | "activity" | "date" | "observation" | "moodAfter"
  | "task" | "obstacle" | "optionA" | "optionB" | "chosen" | "firstMove"
  | "expected" | "outcome" | "actual" | "lesson";
export type Field = { key: FieldKey; label: string; example?: string; kind?: "choice" | "date"; options?: readonly string[] };
type Step = { title: string; fields: readonly Field[] };
type Exercise = { title: string; description: string; summary: string; steps: readonly Step[] };
export const effort = ["Легко", "Терпимо", "Трудно", "Очень трудно"] as const;
export const trialOutcomes = { done: "Попробовал(а)", partial: "Начал(а), но не закончил(а)", skipped: "Не получилось начать" } as const;
export const trialReady = (answers: Answers) => Boolean(answers.task?.trim() && effort.some((value) => value === answers.expected));

const thoughtSteps: readonly Step[] = [
  { title: "Когда мысль вернулась?", fields: [
    { key: "situation", label: "Что происходило в тот момент?", example: "Вечером увидел уведомление" },
    { key: "thought", label: "О чём вы снова начали думать?", example: "Может, стоило тогда ответить по-другому" },
  ] },
  { title: "Что вы сделали потом?", fields: [
    { key: "reaction", label: "Что вы сделали или захотели сделать?", example: "Открыл переписку и пролистал её" },
    { key: "consequence", label: "Что изменилось после этого?", example: "Через двадцать минут всё ещё читал" },
  ] },
  { title: "Заметьте, что мысль вернулась", fields: [] },
  { title: "Если мысль вернётся, что вы хотите сделать?", fields: [
    { key: "action", label: "Что вы хотите сделать?", example: "Отложить телефон и дочитать главу" },
    { key: "cue", label: "В какой момент?", example: "Если пойму, что снова перечитываю переписку перед сном" },
  ] },
];

export const exercises: Record<ExerciseId, Exercise> = {
  "thought-loop": {
    title: practiceTitle, summary: "Запись о мысли", steps: thoughtSteps,
    description: "Вспомните один недавний случай. Что вы сделали, когда мысль вернулась? Как хотите поступить в следующий раз?",
  },
  values: {
    title: "Что для меня важно", summary: "Что для меня важно",
    description: "Подумайте, что для вас сейчас важно в работе, общении с близкими или другой части жизни. Запишите это своими словами.",
    steps: [
      { title: "О чём хотите подумать?", fields: [
        { key: "area", label: "Тема", kind: "choice", options: ["Друзья", "Семья", "Здоровье", "Работа и учёба", "Интересы", "Отдых", "Своя тема"] },
      ] },
      { title: "Что для вас здесь важно?", fields: [
        { key: "value", label: "Как бы вы хотели поступать в подобных ситуациях?", example: "Поддерживать связь, даже когда у всех много дел" },
      ] },
      { title: "Что можно сделать с учётом этого?", fields: [
        { key: "action", label: "Одно возможное действие", example: "Написать другу, с которым давно не разговаривал" },
      ] },
    ],
  },
  identity: {
    title: "Что я хочу сохранить, вернуть или попробовать", summary: "Сохранить, вернуть, попробовать",
    description: "Что из привычного вам хочется оставить? Есть ли что-то, что вы давно отложили или хотели попробовать? Можно ответить на один вопрос.",
    steps: [{ title: "Сохранить, вернуть, попробовать", fields: [
      { key: "keep", label: "Что из того, что уже есть в вашей жизни, хочется оставить?", example: "Встречаться с друзьями по воскресеньям" },
      { key: "resume", label: "Чем вы раньше занимались и хотели бы снова заняться?", example: "Снова ходить в бассейн" },
      { key: "explore", label: "Что давно хотелось попробовать?", example: "Научиться менять камеру на велосипеде" },
    ] }],
  },
  plan: {
    title: "Одно небольшое дело", summary: "Мой план",
    description: "Выберите одно дело и решите, когда за него возьмётесь.",
    steps: [{ title: "Одно небольшое дело", fields: [
      { key: "action", label: "Что хотите сделать?", example: "Найти договор" },
      { key: "cue", label: "Когда?", example: "В субботу после завтрака" },
      { key: "fallback", label: "Если не получится, что сделаете?", example: "Поищу договор в воскресенье вечером" },
    ] }],
  },
  activity: {
    title: "Как прошло дело", summary: "Запись об активности",
    description: "Запишите, что вы делали и как это прошло. Например, чтобы позже решить, стоит ли повторить.",
    steps: [{ title: "Как прошло дело", fields: [
      { key: "activity", label: "Что вы делали?", example: "Разобрал часть вещей перед переездом" },
      { key: "date", label: "Когда?", kind: "date" },
      { key: "observation", label: "Как это прошло?", example: "Сделал один ящик и остановился. Настроение осталось таким же" },
      { key: "moodAfter", label: "Как вы себя чувствовали после?", kind: "choice", options: ["Плохо", "Скорее плохо", "Ни хорошо ни плохо", "Скорее хорошо", "Хорошо"] },
    ] }],
  },
  barrier: {
    title: "Что мешает начать?", summary: "Препятствие и следующий ход",
    description: "Разберите одно дело, которое откладываете. Найдите конкретное препятствие и сравните два способа с ним справиться.",
    steps: [
      { title: "Где вы застреваете?", fields: [
        { key: "task", label: "Какое дело откладываете?", example: "Разобрать вещи, которые нужно забрать" },
        { key: "obstacle", label: "В какой момент дело встаёт и что тогда мешает?", example: "Начинаю собирать вещи, но не знаю, какие из них мои" },
      ] },
      { title: "Что можно изменить?", fields: [
        { key: "optionA", label: "Первый вариант", example: "Сложить отдельно то, что точно моё" },
        { key: "optionB", label: "Второй вариант", example: "Попросить знакомого помочь составить список" },
      ] },
      { title: "Какой вариант стоит проверить?", fields: [
        { key: "chosen", label: "Какой вариант вы выбираете?" },
        { key: "firstMove", label: "С чего начнёте по выбранному варианту?", example: "Отложить в одну коробку свои книги" },
      ] },
    ],
  },
  experiment: {
    title: "Ожидание и реальность", summary: "Что показала попытка",
    description: "Выберите небольшое действие и запишите, насколько трудно, по вашим ожиданиям, будет начать. После попытки вернитесь и сравните с тем, как вышло.",
    steps: [
      { title: "Что вы хотите проверить?", fields: [
        { key: "task", label: "Какое небольшое действие вы попробуете?", example: "Открыть файл и написать первые две строки" },
        { key: "expected", label: "Как вы думаете, насколько трудно будет начать?", kind: "choice", options: effort },
      ] },
      { title: "Как вышло на деле?", fields: [
        { key: "outcome", label: "Что произошло?", kind: "choice", options: Object.values(trialOutcomes) },
        { key: "actual", label: "Насколько трудно было начать?", kind: "choice", options: effort },
        { key: "lesson", label: "Что помогло или помешало? Что вы бы изменили?", example: "С открытым заранее файлом получилось начать" },
      ] },
    ],
  },
};

export type Answers = Partial<Record<FieldKey, string>>;
export type PlanLink = { id: string; action: string };

export const hasAnswers = (answers: Answers) =>
  Object.entries(answers).some(([key, value]) => key !== "date" && value?.trim());

export const canPlan = (answers: Answers) => Boolean(answers.action?.trim() && answers.cue?.trim());

export function missingResult(id: ExerciseId, answers: Answers): string | null {
  if (id === "barrier") {
    const first = answers.optionA?.trim();
    const second = answers.optionB?.trim();
    if (!answers.task?.trim() || !answers.obstacle?.trim()) return "Укажите дело и конкретное препятствие.";
    if (!first || !second || first.toLowerCase() === second.toLowerCase()) return "Запишите два разных способа справиться с препятствием.";
    return (answers.chosen === "optionA" || answers.chosen === "optionB") && answers.firstMove?.trim()
      ? null : "Выберите вариант и укажите, с чего начнёте.";
  }
  if (id === "experiment") {
    if (!trialReady(answers)) return "Сначала запишите действие и ожидание.";
    if (answers.outcome === trialOutcomes.skipped) return answers.lesson?.trim() ? null : "Коротко запишите, что помешало начать.";
    return (answers.outcome === trialOutcomes.done || answers.outcome === trialOutcomes.partial) &&
      effort.some((value) => value === answers.actual) ? null : "Укажите, что произошло и насколько трудно было начать.";
  }
  if (id === "values") return answers.value?.trim() ? null : "Чтобы сохранить запись, напишите, что для вас важно.";
  if (id === "plan") return canPlan(answers) ? null : "Чтобы сохранить план, укажите дело и когда хотите его сделать.";
  if (id === "activity") {
    if (!answers.activity?.trim() || !answers.date) return "Чтобы сохранить запись, укажите занятие и дату.";
    return answers.date > today() ? "Укажите сегодняшнюю или более раннюю дату." : null;
  }
  return hasAnswers(answers) ? null : "Можно закончить без записи или вернуться к вопросам.";
}

export function today() {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0")).join("-");
}

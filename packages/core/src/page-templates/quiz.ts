// A quiz with a score (T-0240). The questions are plain html; our fixed script reads the right answers and result messages from one escaped JSON block and
// adds up the score on the visitor's screen. Nothing is saved.
import { card, esc, json, page, prose } from "./html";
import { list, object, paragraphs, text, whole } from "./schema";
import type { PageTemplate } from "./template";

interface Quiz {
  title: string;
  intro?: string;
  questions: { question: string; choices: string[]; answer: string; why?: string }[];
  results?: { atLeast: number; message: string }[];
}

const RESULTS = [
  { atLeast: 100, message: "Perfect score!" },
  { atLeast: 60, message: "Nicely done." },
  { atLeast: 0, message: "A good excuse to try again." },
];

const SCRIPT = `(function(){
var data=JSON.parse(document.getElementById('quiz-data').textContent),all=Array.prototype.slice.call(document.querySelectorAll('fieldset[data-question]'));
var check=document.getElementById('quiz-check'),again=document.getElementById('quiz-again'),score=document.getElementById('quiz-score');
function inputs(f){return Array.prototype.slice.call(f.querySelectorAll('input'))}
check.addEventListener('click',function(){
 var left=all.filter(function(f){return !f.querySelector('input:checked')}).length;
 if(left){score.textContent='Answer every question first ('+left+' to go).';return}
 var right=0;
 all.forEach(function(f,i){
  var list=inputs(f),picked=list.indexOf(f.querySelector('input:checked')),q=data.questions[i],ok=picked===q.answer;if(ok)right++;
  var out=f.querySelector('.verdict');out.textContent=(ok?'✓ Right.':'✗ The answer is: '+list[q.answer].parentElement.textContent.trim()+'.')+(q.why?' '+q.why:'');out.hidden=false;
  list.forEach(function(n){n.disabled=true})});
 var percent=right*100/all.length,result=data.results.filter(function(r){return percent>=r.atLeast}).sort(function(a,b){return b.atLeast-a.atLeast})[0];
 score.textContent='You got '+right+' of '+all.length+'.'+(result?' '+result.message:'');
 check.hidden=true;again.hidden=false});
again.addEventListener('click',function(){
 all.forEach(function(f){inputs(f).forEach(function(n){n.disabled=false;n.checked=false});f.querySelector('.verdict').hidden=true});
 score.textContent='';check.hidden=false;again.hidden=true;document.getElementById('intro').scrollIntoView()});
check.hidden=false;
})();`;

export const QUIZ: PageTemplate<Quiz> = {
  id: "quiz",
  title: "Quiz",
  useWhen: "A light or serious quiz: questions with choices, one right answer each, and a score with a message at the end.",
  suggestion: "A short quiz about the planets for a family evening",
  schema: object(
    {
      title: text(100),
      intro: paragraphs(300),
      questions: list(
        object(
          {
            question: text(200),
            choices: list(text(100), 2, 5),
            answer: text(100, { description: "The right choice, copied exactly from choices" }),
            why: text(200, { description: "One line shown after answering" }),
          },
          ["question", "choices", "answer"],
        ),
        1,
        20,
      ),
      results: list(object({ atLeast: whole(0, 100, { description: "Lowest percent right that gets this message" }), message: text(150) }, ["atLeast", "message"]), 0, 4),
    },
    ["title", "questions"],
  ),
  example: {
    title: "How well do you know the ocean?",
    intro: "Three quick questions.",
    questions: [
      { question: "Which is the deepest ocean?", choices: ["Atlantic", "Pacific", "Indian"], answer: "Pacific", why: "The Mariana Trench is there." },
      { question: "How many hearts has an octopus?", choices: ["One", "Two", "Three"], answer: "Three" },
      { question: "A group of jellyfish is called a…", choices: ["Smack", "Pod", "Herd"], answer: "Smack" },
    ],
    results: [
      { atLeast: 100, message: "You may be part fish." },
      { atLeast: 50, message: "Solid sea legs." },
      { atLeast: 0, message: "Time for a swim." },
    ],
  },
  check: (d) =>
    d.questions.flatMap((q, n) =>
      new Set(q.choices).size !== q.choices.length
        ? [`questions[${n}].choices: two choices are the same`]
        : q.choices.includes(q.answer)
          ? []
          : [`questions[${n}].answer: must be copied exactly from its choices: ${q.choices.map((c) => JSON.stringify(c)).join(", ")}`],
    ),
  render(d) {
    const questions = d.questions.map(
      (q, n) =>
        `<section id="question-${n + 1}"><fieldset data-question><legend>Question ${n + 1} of ${d.questions.length}</legend><p><strong>${esc(q.question)}</strong></p>` +
        q.choices.map((c) => `<label><input type="radio" name="q${n}"> <span>${esc(c)}</span></label>`).join("") +
        `<p class="verdict" role="status" hidden></p></fieldset></section>`,
    );
    const data = { questions: d.questions.map((q) => ({ answer: q.choices.indexOf(q.answer), ...(q.why ? { why: q.why } : {}) })), results: d.results ?? RESULTS };
    const end = card(
      "score",
      "Your score",
      `<p id="quiz-score" role="status"></p><noscript><p>The score needs scripts to be on.</p></noscript>` +
        `<button type="button" id="quiz-check" hidden>Show my score</button><button type="button" id="quiz-again" data-look="quiet" hidden>Try again</button>`,
    );
    return page({
      art: "quiz",
      title: d.title,
      description: d.intro ?? `A quiz of ${d.questions.length} questions.`,
      lead: d.intro ? prose(d.intro) : "",
      body: [...questions, end, `<script type="application/json" id="quiz-data">${json(data)}</script>`].join("\n"),
      style: "header,section{overflow-wrap:anywhere}fieldset{min-width:0;margin-bottom:1.25rem}.verdict{margin:.75rem 0 0;font-weight:600}",
      script: SCRIPT,
    });
  },
};

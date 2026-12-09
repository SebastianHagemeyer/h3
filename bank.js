/* H3 question bank: SAMPLE.
 *
 * The real banks (Years 7 to 10) are not in this public repository; your
 * school gets them separately. Drop them in next to this file (they are in
 * .gitignore, so they cannot be committed here by accident):
 *   bank-y7.js     Year 7 (replaces this sample when it is there)
 *   bank-y8.js     Year 8
 *   bank-y9.js     Year 9
 *   bank-y10.js    Year 10
 * A missing year simply shows no sets. See the README for the format.
 *
 * These sample questions are original, written to show each question type. */
window.H3_BANK = {
 "course": "Hallam Homework Hub",
 "year": 7,
 "sets": [
  {
   "id": "sample-a",
   "chapter": "Chapter 1: Sample chapter",
   "title": "1A Try H3",
   "description": "A few questions of each type, so you can see how H3 marks them.",
   "questions": [
    {
     "id": "q1a",
     "label": "1a",
     "section": "Fluency",
     "stem": "Work these out.",
     "prompt": "$347 + 256$",
     "type": "numeric",
     "answer": "603"
    },
    {
     "id": "q1b",
     "label": "1b",
     "section": "Fluency",
     "stem": "Work these out.",
     "prompt": "$12 \\times 15$",
     "type": "numeric",
     "answer": "180"
    },
    {
     "id": "q2",
     "label": "2",
     "section": "Fluency",
     "stem": null,
     "prompt": "Write $1000 + 400 + 6$ as a single number.",
     "type": "numeric",
     "answer": "1406"
    },
    {
     "id": "q3",
     "label": "3",
     "section": "Understanding",
     "stem": null,
     "prompt": "Write the number $14$ in Roman numerals.",
     "type": "text",
     "answer": "XIV"
    },
    {
     "id": "q4",
     "label": "4",
     "section": "Understanding",
     "stem": "Arrange these numbers from smallest to largest. Separate them with commas.",
     "prompt": "509, 95, 590, 59",
     "type": "ordered",
     "answer": ["59", "95", "509", "590"]
    },
    {
     "id": "q5",
     "label": "5",
     "section": "Reasoning",
     "stem": null,
     "prompt": "Is $7 \\times 8$ bigger than $60$?",
     "type": "choice",
     "options": ["Yes", "No"],
     "answer": 1
    }
   ]
  }
 ]
};

# ArticleX

ArticleX is a Firebase-backed publishing platform for writing and discovering articles. Readers can browse the public feed, search articles, and filter by tag. Signed-in users can publish articles, upload cover images, like and bookmark posts, and join discussions through comments and replies.

## Stack

| Component | Technology |
| --- | --- |
| Frontend | HTML, CSS, and vanilla JavaScript on Firebase Hosting |
| API | Express on the second-generation Firebase Cloud Function `apiV2` in `us-central1` |
| Authentication | Firebase Authentication with email/password and Google sign-in |
| Data | Cloud Firestore for articles, profiles, and discussions |
| Media | Firebase Storage for article covers and profile avatars |

## Getting started

1. Install Node.js 20 (the runtime configured by this repository), npm, and the Firebase CLI. Clone the project and install the Cloud Functions dependencies.

   ```bash
   git clone https://github.com/CodeFoodiee/ArticleX.git
   cd ArticleX
   npm install -g firebase-tools
   npm ci --prefix functions
   ```

2. Create a project in the [Firebase Console](https://console.firebase.google.com/). Enable Cloud Firestore and Cloud Storage, enable the **Email/Password** and **Google** sign-in providers, and register a Firebase web app. Use the **Blaze** billing plan to deploy Cloud Functions.
3. Copy the frontend config template.

   ```bash
   cp frontend/firebase-config.example.js frontend/firebase-config.js
   ```

   Fill in `window.FIREBASE_CONFIG` with the values from your registered Firebase web app. Use the exact storage bucket name shown in the console.
4. Sign in to Firebase and deploy from the repository root. Replace `YOUR_PROJECT_ID` with your Firebase project ID.

   ```bash
   firebase login
   firebase deploy --project YOUR_PROJECT_ID
   ```

   This deploys the static frontend, the API, the Firestore rules and indexes, and the Storage rules. Open `https://YOUR_PROJECT_ID.web.app`.

## Local preview

From the repository root, start the Hosting and Functions emulators together. Keep the frontend API base set to `/api` so the Hosting rewrite routes requests to `apiV2`.

```bash
firebase emulators:start --only hosting,functions --project YOUR_PROJECT_ID
```

Open the Hosting URL printed by the CLI. This setup previews the frontend and API locally. Firebase Authentication, Firestore, and Storage can still use the configured Firebase project, so use a dedicated development project when testing writes.

## Using ArticleX

- **Read.** Browse the feed, search by keyword, or filter by tag. Open an article to read it and view its discussion.
- **Publish.** Sign in and open the writing page to create an article. Add tags, upload a cover image, and use the Markdown preview before publishing. Drafts are saved in the browser.
- **Interact.** Sign in to like, bookmark, comment, or reply. Open your profile to update your bio or avatar and revisit saved articles.

## API

Firebase Hosting forwards `/api/**` to `apiV2`. Protected routes require a Firebase ID token in the `Authorization: Bearer <ID_TOKEN>` header.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | Check API availability |
| GET | `/api/articles` | Public | List articles |
| GET | `/api/articles/tags` | Public | List tags |
| GET | `/api/articles/:id` | Public | Read an article and its comments |
| POST | `/api/articles` | Signed in | Publish an article |
| PUT, DELETE | `/api/articles/:id` | Article owner | Edit or delete an article |
| POST | `/api/articles/:id/like` | Signed in | Toggle a like |
| POST | `/api/articles/:id/bookmark` | Signed in | Toggle a bookmark |
| POST | `/api/articles/:id/comments` | Signed in | Add a comment |
| POST | `/api/articles/:id/comments/:commentId/replies` | Signed in | Reply to a comment |
| DELETE | `/api/articles/:id/comments/:commentId` | Comment owner | Delete a comment |
| GET, PUT, DELETE | `/api/auth/me` | Signed in | Read, update, or delete your account |

```bash
curl "https://YOUR_PROJECT_ID.web.app/api/articles?tag=technology&page=1&limit=9"
```

The article list also accepts `search`, `authorId`, and `sort`. Keyword search filters the articles fetched for the requested page, so matching articles can appear on later pages.

## Repository layout

| Path | Contents |
| --- | --- |
| [`frontend/`](frontend/) | Static pages, styles, Firebase client, and configuration template |
| [`functions/`](functions/) | Cloud Function entry point, Express routes, controllers, and authentication middleware |
| [`firebase.json`](firebase.json) | Hosting, Functions, Firestore, and Storage configuration |
| [`firestore.rules`](firestore.rules), [`firestore.indexes.json`](firestore.indexes.json) | Firestore access rules and indexes |
| [`storage.rules`](storage.rules) | Firebase Storage access and upload rules |

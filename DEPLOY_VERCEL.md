# Deploy no Vercel — AgroCaderno (Vite + React + Firebase)

Este projeto está configurado para deploy direto no **Vercel** conectado ao **Firebase** (Authentication, Cloud Firestore com cache offline e Firebase Storage).

## Arquivos de Deploy
- `vercel.json`: Configura `buildCommand` (`npm run build`), `outputDirectory` (`dist`), headers do Service Worker (`/sw.js`), manifesto PWA e rewrite SPA (`/index.html`).
- `firebase-applet-config.json`: Configuração pública do projeto Firebase (Auth, Firestore e Storage). Para apontar para outro projeto Firebase próprio, basta substituir os valores desse arquivo pelos do seu novo app Web no Firebase Console.
- `firestore.rules`: Regras de segurança multiusuário e RBAC para implantação no Firestore (`firebase deploy --only firestore:rules`).
- `public/`: Ícones PWA (`pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`, `icon.svg`).

## Passos para Publicar no Vercel
1. Envie o projeto para o GitHub, GitLab ou Bitbucket (ou execute `npx vercel --prod`).
2. No painel do Vercel, importe o repositório mantendo:
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. No **Firebase Console > Authentication > Sign-in method**, mantenha o provedor **E-mail/senha** ativado para permitir login e cadastro dos produtores.
4. Após o deploy, copie a URL gerada (ex.: `https://agrocaderno.vercel.app`) e adicione-a em **Firebase Console > Authentication > Settings > Authorized domains**.
5. No **Firebase Console > Storage**, habilite o Storage caso ainda não tenha ativado o bucket para anexos de fotos em produção.

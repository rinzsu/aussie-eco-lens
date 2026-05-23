import { Amplify } from 'aws-amplify';

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId:       import.meta.env.VITE_COGNITO_USER_POOL_ID  ?? 'ap-southeast-2_s93XnTgLw',
      userPoolClientId: import.meta.env.VITE_COGNITO_CLIENT_ID     ?? '76aks8uho2fcejc6a3p3k7iusf',
      loginWith: {
        email: true,
      },
    },
  },
});

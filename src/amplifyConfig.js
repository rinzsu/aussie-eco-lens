import { Amplify } from 'aws-amplify';

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId:       'ap-southeast-2_s93XnTgLw',
      userPoolClientId: '76aks8uho2fcejc6a3p3k7iusf',
      loginWith: {
        email: true,
      },
    },
  },
});

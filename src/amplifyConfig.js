import { Amplify } from 'aws-amplify';

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId:       'us-east-1_URd79I4Qf',
      userPoolClientId: '5vl0tf3i34fvom73psil9f8una',
      loginWith: {
        email: true,
      },
    },
  },
});

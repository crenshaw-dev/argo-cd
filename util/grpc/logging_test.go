package grpc

import (
	"bytes"
	"context"
	"fmt"
	"testing"

	"github.com/golang-jwt/jwt/v5"
	"github.com/sirupsen/logrus"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"

	"github.com/argoproj/argo-cd/v3/pkg/apiclient/account"
	"github.com/argoproj/argo-cd/v3/pkg/apiclient/session"
)

func Test_JSONLogging(t *testing.T) {
	t.Parallel()
	l := logrus.New()
	l.SetFormatter(&logrus.JSONFormatter{})
	var buf bytes.Buffer
	l.SetOutput(&buf)
	entry := logrus.NewEntry(l)

	c := t.Context()
	req := new(account.CreateTokenRequest)
	req.Name = "create-token-name"
	info := &grpc.UnaryServerInfo{}
	handler := func(_ context.Context, _ any) (any, error) {
		return nil, nil
	}
	interceptor := PayloadUnaryServerInterceptor(entry, false, nil)
	_, err := interceptor(c, req, info, handler)
	require.NoError(t, err)

	out := buf.String()
	assert.Contains(t, out, fmt.Sprintf(`"grpc.request.content":{"name":%q`, req.Name))
}

func Test_logRequest(t *testing.T) {
	t.Parallel()
	c := t.Context()
	//nolint:staticcheck
	c = context.WithValue(c, "claims", jwt.MapClaims{"groups": []string{"expected-group-claim"}})
	req := new(account.CreateTokenRequest)
	req.Name = "create-token-name"
	info := &grpc.UnaryServerInfo{}
	handler := func(_ context.Context, _ any) (any, error) {
		return nil, nil
	}

	t.Run("with debug enabled, group claims are logged", func(t *testing.T) {
		t.Parallel()
		l := logrus.New()
		l.SetFormatter(&logrus.JSONFormatter{})
		var buf bytes.Buffer
		l.SetOutput(&buf)
		l.SetLevel(logrus.DebugLevel)
		entry := logrus.NewEntry(l)

		interceptor := PayloadUnaryServerInterceptor(entry, true, nil)

		_, err := interceptor(c, req, info, handler)
		require.NoError(t, err)

		out := buf.String()
		assert.Contains(t, out, "expected-group-claim")
	})

	t.Run("with debug not enabled, group claims aren't logged", func(t *testing.T) {
		t.Parallel()
		l := logrus.New()
		l.SetFormatter(&logrus.JSONFormatter{})
		var buf bytes.Buffer
		l.SetOutput(&buf)
		l.SetLevel(logrus.InfoLevel)
		entry := logrus.NewEntry(l)

		interceptor := PayloadUnaryServerInterceptor(entry, true, nil)

		_, err := interceptor(c, req, info, handler)
		require.NoError(t, err)

		out := buf.String()
		assert.NotContains(t, out, "expected-group-claim")
	})
}

func Test_RestrictedPayloadLogging(t *testing.T) {
	t.Parallel()
	const pwMethod = "/account.AccountService/UpdatePassword"
	const sessionMethod = "/session.SessionService/Create"
	restricted := map[string]LoggedFields{
		pwMethod:      AllowFields(&account.UpdatePasswordRequest{}, "name"),
		sessionMethod: {},
	}
	run := func(t *testing.T, method string, req any, format logrus.Formatter) string {
		t.Helper()
		l := logrus.New()
		l.SetFormatter(format)
		var buf bytes.Buffer
		l.SetOutput(&buf)
		interceptor := PayloadUnaryServerInterceptor(logrus.NewEntry(l), false, restricted)
		_, err := interceptor(t.Context(), req, &grpc.UnaryServerInfo{FullMethod: method}, func(_ context.Context, _ any) (any, error) {
			return nil, nil
		})
		require.NoError(t, err)
		return buf.String()
	}
	pw := &account.UpdatePasswordRequest{Name: "alice", CurrentPassword: "old-hunter2", NewPassword: "new-hunter3"}

	for name, format := range map[string]logrus.Formatter{"json": &logrus.JSONFormatter{}, "text": &logrus.TextFormatter{}} {
		t.Run("allowed fields are logged, others aren't ("+name+")", func(t *testing.T) {
			t.Parallel()
			out := run(t, pwMethod, pw, format)
			assert.Contains(t, out, "received unary call "+pwMethod)
			assert.Contains(t, out, "alice")
			assert.NotContains(t, out, "hunter")
			// The caller's message is untouched.
			assert.Equal(t, "old-hunter2", pw.CurrentPassword)
		})
		t.Run("method with no allowed fields is logged without content ("+name+")", func(t *testing.T) {
			t.Parallel()
			out := run(t, sessionMethod, &session.SessionCreateRequest{Username: "admin", Password: "hunter2"}, format)
			assert.Contains(t, out, "received unary call "+sessionMethod)
			assert.NotContains(t, out, "grpc.request.content")
			assert.NotContains(t, out, "admin")
			assert.NotContains(t, out, "hunter2")
		})
	}

	t.Run("message of an unexpected type is logged without content", func(t *testing.T) {
		t.Parallel()
		out := run(t, pwMethod, &session.SessionCreateRequest{Username: "admin", Password: "hunter2"}, &logrus.JSONFormatter{})
		assert.Contains(t, out, "received unary call "+pwMethod)
		assert.NotContains(t, out, "grpc.request.content")
		assert.NotContains(t, out, "hunter2")
	})

	t.Run("unrestricted method logs the whole request", func(t *testing.T) {
		t.Parallel()
		out := run(t, "/account.AccountService/Other", pw, &logrus.JSONFormatter{})
		assert.Contains(t, out, "old-hunter2")
	})
}

func TestAllowFields_PanicsOnUnknownField(t *testing.T) {
	t.Parallel()
	assert.Panics(t, func() { AllowFields(&session.SessionCreateRequest{}, "user") })
	assert.NotPanics(t, func() { AllowFields(&session.SessionCreateRequest{}, "username") })
}

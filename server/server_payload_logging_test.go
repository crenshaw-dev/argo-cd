package server

import (
	"bytes"
	"context"
	"testing"

	"github.com/sirupsen/logrus"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"

	applicationpkg "github.com/argoproj/argo-cd/v3/pkg/apiclient/application"
	grpc_util "github.com/argoproj/argo-cd/v3/util/grpc"
)

func TestRestrictedPayloadLogging(t *testing.T) {
	t.Parallel()
	// AllowFields panics on a field name that doesn't exist, so building the map checks every entry.
	require.NotPanics(t, func() { restrictedPayloadLogging() })

	t.Run("PatchResource logs the target but not the patch", func(t *testing.T) {
		t.Parallel()
		l := logrus.New()
		l.SetFormatter(&logrus.JSONFormatter{})
		var buf bytes.Buffer
		l.SetOutput(&buf)
		interceptor := grpc_util.PayloadUnaryServerInterceptor(logrus.NewEntry(l), false, restrictedPayloadLogging())
		req := &applicationpkg.ApplicationResourcePatchRequest{
			Name:         new("guestbook"),
			AppNamespace: new("argocd"),
			Namespace:    new("default"),
			ResourceName: new("db-credentials"),
			Version:      new("v1"),
			Kind:         new("Secret"),
			Patch:        new(`{"data":{"password":"c2VjcmV0"}}`),
			PatchType:    new("merge"),
		}
		info := &grpc.UnaryServerInfo{FullMethod: "/application.ApplicationService/PatchResource"}
		_, err := interceptor(t.Context(), req, info, func(_ context.Context, _ any) (any, error) { return nil, nil })
		require.NoError(t, err)

		out := buf.String()
		assert.Contains(t, out, `"grpc.request.content":{"appNamespace":"argocd","kind":"Secret","name":"guestbook","namespace":"default","patchType":"merge","resourceName":"db-credentials","version":"v1"}`)
		assert.NotContains(t, out, "c2VjcmV0")
	})
}

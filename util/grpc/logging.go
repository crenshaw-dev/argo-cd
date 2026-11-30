package grpc

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"time"

	"github.com/gogo/protobuf/jsonpb"
	"github.com/gogo/protobuf/proto"
	"github.com/golang-jwt/jwt/v5"
	"github.com/grpc-ecosystem/go-grpc-middleware/v2/interceptors"
	"github.com/grpc-ecosystem/go-grpc-middleware/v2/interceptors/logging"
	"github.com/sirupsen/logrus"
	"google.golang.org/grpc"
)

// LoggedFields is an allowlist of the top-level fields of one request message type that may be
// logged. Fields are matched by their JSON name and copied as a whole: a nested message is either
// logged entirely or not at all. Fields not in the list, including oneof fields, are never logged.
// The zero value allows no fields: the request is logged without its content.
type LoggedFields struct {
	msgType reflect.Type
	indexes []int
}

// AllowFields returns an allowlist of the named top-level fields of msg's type. It panics if a name
// isn't a field of that type, so a typo or a renamed field fails at startup instead of silently
// logging less.
func AllowFields(msg proto.Message, jsonNames ...string) LoggedFields {
	t := reflect.TypeOf(msg)
	if t == nil || t.Kind() != reflect.Pointer || t.Elem().Kind() != reflect.Struct {
		panic(fmt.Sprintf("AllowFields: %T is not a pointer to a struct", msg))
	}
	f := LoggedFields{msgType: t}
	for _, name := range jsonNames {
		idx := -1
		for i := range t.Elem().NumField() {
			if jsonName(t.Elem().Field(i)) == name {
				idx = i
				break
			}
		}
		if idx < 0 {
			panic(fmt.Sprintf("AllowFields: %T has no field with JSON name %q", msg, name))
		}
		f.indexes = append(f.indexes, idx)
	}
	return f
}

func jsonName(f reflect.StructField) string {
	name, _, _ := strings.Cut(f.Tag.Get("json"), ",")
	return name
}

// filter returns the allowed fields of msg, keyed by JSON name, or nil if no fields are allowed or
// msg isn't of the allowlist's type.
//
// The result is serialized with encoding/json, not jsonpb: jsonpb refuses to marshal a proto2
// message whose required fields are unset, which a filtered copy usually is, and logrus then drops
// the whole log line.
func (f LoggedFields) filter(msg any) *filteredRequest {
	v := reflect.ValueOf(msg)
	if len(f.indexes) == 0 || !v.IsValid() || v.Type() != f.msgType || v.IsNil() {
		return nil
	}
	fields := make(map[string]any, len(f.indexes))
	for _, i := range f.indexes {
		fv := v.Elem().Field(i)
		if fv.IsZero() {
			continue
		}
		fields[jsonName(f.msgType.Elem().Field(i))] = fv.Interface()
	}
	return &filteredRequest{fields: fields}
}

type filteredRequest struct {
	fields map[string]any
}

func (r *filteredRequest) MarshalJSON() ([]byte, error) {
	return json.Marshal(r.fields)
}

// String is used by the text formatter. Without it, pointer fields would print as addresses.
func (r *filteredRequest) String() string {
	b, err := r.MarshalJSON()
	if err != nil {
		return fmt.Sprintf("<unable to marshal request: %v>", err)
	}
	return string(b)
}

func logRequest(ctx context.Context, entry *logrus.Entry, info string, pbMsg any, logClaims bool) {
	if logClaims {
		claims := ctx.Value("claims")
		mapClaims, ok := claims.(jwt.MapClaims)
		if ok {
			claimsCopy := make(map[string]any)
			for k, v := range mapClaims {
				if k != "groups" || entry.Logger.IsLevelEnabled(logrus.DebugLevel) {
					claimsCopy[k] = v
				}
			}
			if data, err := json.Marshal(claimsCopy); err == nil {
				entry = entry.WithField("grpc.request.claims", string(data))
			}
		}
	}
	switch p := pbMsg.(type) {
	case *filteredRequest:
		entry = entry.WithField("grpc.request.content", p)
	case proto.Message:
		entry = entry.WithField("grpc.request.content", &jsonpbMarshalleble{p})
	}
	entry.Info(info)
}

type jsonpbMarshalleble struct {
	proto.Message
}

func (j *jsonpbMarshalleble) MarshalJSON() ([]byte, error) {
	var b bytes.Buffer
	m := &jsonpb.Marshaler{}
	err := m.Marshal(&b, j.Message)
	if err != nil {
		return nil, fmt.Errorf("jsonpb serializer failed: %w", err)
	}
	return b.Bytes(), nil
}

type reporter struct {
	ctx       context.Context
	entry     *logrus.Entry
	logClaims bool
	info      string
	// fields, when set, restricts what is logged of the request.
	fields *LoggedFields
}

func (r *reporter) PostCall(_ error, _ time.Duration) {}

func (r *reporter) PostMsgSend(_ any, _ error, _ time.Duration) {}

func (r *reporter) PostMsgReceive(payload any, err error, _ time.Duration) {
	if err != nil {
		return
	}
	if r.fields != nil {
		// Pass a nil interface, not a typed nil, when nothing may be logged.
		if filtered := r.fields.filter(payload); filtered != nil {
			payload = filtered
		} else {
			payload = nil
		}
	}
	logRequest(r.ctx, r.entry, r.info, payload, r.logClaims)
}

// PayloadStreamServerInterceptor logs each received request message. For methods in restricted
// (keyed by full method name), only the allowlisted top-level fields of the request are logged.
func PayloadStreamServerInterceptor(entry *logrus.Entry, logClaims bool, restricted map[string]LoggedFields) grpc.StreamServerInterceptor {
	return interceptors.StreamServerInterceptor(reportable(entry, "streaming", logClaims, restricted))
}

// PayloadUnaryServerInterceptor logs each received request. For methods in restricted (keyed by
// full method name), only the allowlisted top-level fields of the request are logged.
func PayloadUnaryServerInterceptor(entry *logrus.Entry, logClaims bool, restricted map[string]LoggedFields) grpc.UnaryServerInterceptor {
	return interceptors.UnaryServerInterceptor(reportable(entry, "unary", logClaims, restricted))
}

func reportable(entry *logrus.Entry, callType string, logClaims bool, restricted map[string]LoggedFields) interceptors.CommonReportableFunc {
	return func(ctx context.Context, c interceptors.CallMeta) (interceptors.Reporter, context.Context) {
		r := &reporter{
			ctx:       ctx,
			entry:     entry,
			info:      fmt.Sprintf("received %s call %s", callType, c.FullMethod()),
			logClaims: logClaims,
		}
		if f, ok := restricted[c.FullMethod()]; ok {
			r.fields = &f
		}
		return r, ctx
	}
}

// InterceptorLogger adapts logrus logger to interceptor logger.
func InterceptorLogger(l logrus.FieldLogger) logging.Logger {
	return logging.LoggerFunc(func(_ context.Context, lvl logging.Level, msg string, fields ...any) {
		f := make(map[string]any, len(fields)/2)
		i := logging.Fields(fields).Iterator()
		for i.Next() {
			k, v := i.At()
			f[k] = v
		}
		l := l.WithFields(f)

		switch lvl {
		case logging.LevelDebug:
			l.Debug(msg)
		case logging.LevelInfo:
			l.Info(msg)
		case logging.LevelWarn:
			l.Warn(msg)
		case logging.LevelError:
			l.Error(msg)
		default:
			panic(fmt.Sprintf("unknown level %v", lvl))
		}
	})
}

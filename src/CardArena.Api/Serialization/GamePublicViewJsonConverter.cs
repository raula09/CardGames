using System.Text.Json;
using System.Text.Json.Serialization;
using CardArena.Core.Engine;

namespace CardArena.Api.Serialization;

/// <summary>
/// Serializes <see cref="IGamePublicView"/> using its concrete runtime type (e.g.
/// <c>BuraPublicView</c>) so game-specific properties are not dropped by
/// <see cref="System.Text.Json"/> interface serialization.
/// </summary>
public sealed class GamePublicViewJsonConverter : JsonConverter<IGamePublicView>
{
    /// <inheritdoc />
    public override IGamePublicView? Read(
        ref Utf8JsonReader reader,
        Type typeToConvert,
        JsonSerializerOptions options)
        => throw new NotSupportedException("Deserializing IGamePublicView is not supported.");

    /// <inheritdoc />
    public override void Write(
        Utf8JsonWriter writer,
        IGamePublicView value,
        JsonSerializerOptions options)
    {
        if (value is null)
        {
            writer.WriteNullValue();
            return;
        }

        JsonSerializer.Serialize(writer, value, value.GetType(), options);
    }
}

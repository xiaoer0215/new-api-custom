package ali

import (
	"strings"

	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

type AliMediaContent struct {
	Image string `json:"image,omitempty"`
	Text  string `json:"text,omitempty"`
}

type TaskResult struct {
	B64Image string `json:"b64_image,omitempty"`
	Url      string `json:"url,omitempty"`
	Code     string `json:"code,omitempty"`
	Message  string `json:"message,omitempty"`
}

type AliOutput struct {
	TaskId       string       `json:"task_id,omitempty"`
	TaskStatus   string       `json:"task_status,omitempty"`
	Text         string       `json:"text"`
	FinishReason string       `json:"finish_reason"`
	Message      string       `json:"message,omitempty"`
	Code         string       `json:"code,omitempty"`
	Results      []TaskResult `json:"results,omitempty"`
	Choices      []struct {
		FinishReason string `json:"finish_reason,omitempty"`
		Message      struct {
			Role             string            `json:"role,omitempty"`
			Content          []AliMediaContent `json:"content,omitempty"`
			ReasoningContent string            `json:"reasoning_content,omitempty"`
		} `json:"message"`
	} `json:"choices,omitempty"`
}

func (o *AliOutput) ChoicesToOpenAIImageDate(c *gin.Context, responseFormat string) []dto.ImageData {
	var imageData []dto.ImageData
	for _, choice := range o.Choices {
		var data dto.ImageData
		for _, content := range choice.Message.Content {
			if content.Image != "" {
				if strings.HasPrefix(content.Image, "http") {
					var b64JSON string
					if responseFormat == "b64_json" {
						_, b64, err := service.GetImageFromUrl(content.Image)
						if err != nil {
							logger.LogError(c, "get_image_data_failed: "+err.Error())
							continue
						}
						b64JSON = b64
					}
					data.Url = content.Image
					data.B64Json = b64JSON
				} else {
					data.B64Json = content.Image
				}
			} else if content.Text != "" {
				data.RevisedPrompt = content.Text
			}
		}
		imageData = append(imageData, data)
	}
	return imageData
}

func (o *AliOutput) ResultToOpenAIImageDate(c *gin.Context, responseFormat string) []dto.ImageData {
	var imageData []dto.ImageData
	for _, result := range o.Results {
		var b64JSON string
		if responseFormat == "b64_json" {
			_, b64, err := service.GetImageFromUrl(result.Url)
			if err != nil {
				logger.LogError(c, "get_image_data_failed: "+err.Error())
				continue
			}
			b64JSON = b64
		} else {
			b64JSON = result.B64Image
		}
		imageData = append(imageData, dto.ImageData{Url: result.Url, B64Json: b64JSON})
	}
	return imageData
}

type AliResponse struct {
	Output AliOutput `json:"output"`
	Usage  AliUsage  `json:"usage"`
	AliError
}

type AliImageRequest struct {
	Model          string             `json:"model"`
	Input          any                `json:"input"`
	Parameters     AliImageParameters `json:"parameters"`
	ResponseFormat string             `json:"response_format,omitempty"`
}

type AliImageParameters struct {
	Size             string `json:"size,omitempty"`
	N                *uint  `json:"n,omitempty"`
	Steps            string `json:"steps,omitempty"`
	Scale            string `json:"scale,omitempty"`
	Watermark        *bool  `json:"watermark,omitempty"`
	PromptExtend     *bool  `json:"prompt_extend,omitempty"`
	ThinkingMode     *bool  `json:"thinking_mode,omitempty"`
	EnableSequential *bool  `json:"enable_sequential,omitempty"`
	BboxList         any    `json:"bbox_list,omitempty"`
	ColorPalette     any    `json:"color_palette,omitempty"`
	Seed             *int   `json:"seed,omitempty"`
}

func (p *AliImageParameters) PromptExtendValue() bool {
	return p != nil && p.PromptExtend != nil && *p.PromptExtend
}

type AliImageInput struct {
	Prompt         string       `json:"prompt,omitempty"`
	NegativePrompt string       `json:"negative_prompt,omitempty"`
	Messages       []AliMessage `json:"messages,omitempty"`
}

type WanImageInput struct {
	Prompt         string   `json:"prompt"`
	Images         []string `json:"images"`
	NegativePrompt string   `json:"negative_prompt,omitempty"`
}

type WanImageParameters struct {
	N         int     `json:"n,omitempty"`
	Watermark *bool   `json:"watermark,omitempty"`
	Seed      int     `json:"seed,omitempty"`
	Strength  float64 `json:"strength,omitempty"`
}
